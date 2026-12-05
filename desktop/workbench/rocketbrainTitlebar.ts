import { CancellationTokenSource } from '../../base/common/cancellation.js';
import { DisposableStore } from '../../base/common/lifecycle.js';
import { isWindows } from '../../base/common/platform.js';
import type { CodeWindow } from '../../base/browser/window.js';
import { URI } from '../../base/common/uri.js';
import { ICodeEditor, IViewZone } from '../../editor/browser/editorBrowser.js';
import type { IEditorDecorationsCollection } from '../../editor/common/editorCommon.js';
import { DiffEditorWidget } from '../../editor/browser/widget/diffEditor/diffEditorWidget.js';
import { EditorOption } from '../../editor/common/config/editorOptions.js';
import { MenuId, MenuRegistry } from '../../platform/actions/common/actions.js';
import { IActionWidgetService } from '../../platform/actionWidget/browser/actionWidget.js';
import { CommandsRegistry, ICommandService } from '../../platform/commands/common/commands.js';
import { ContextKeyExpr, IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import type { IContextKey } from '../../platform/contextkey/common/contextkey.js';
import { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IListService } from '../../platform/list/browser/listService.js';
import { INotificationService } from '../../platform/notification/common/notification.js';
import { Extensions as QuickAccessExtensions, IQuickAccessRegistry } from '../../platform/quickinput/common/quickAccess.js';
import { IQuickInputService, IQuickPickItem } from '../../platform/quickinput/common/quickInput.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { IWorkspaceContextService } from '../../platform/workspace/common/workspace.js';
import { IWorkspaceTrustManagementService } from '../../platform/workspace/common/workspaceTrust.js';
import { ISearchService } from '../services/search/common/search.js';
import type { ISearchConfiguration, ITextQuery } from '../services/search/common/search.js';
import { IWorkspacesService } from '../../platform/workspaces/common/workspaces.js';
import { IHostService } from '../services/host/browser/host.js';
import { IStatusbarService } from '../services/statusbar/browser/statusbar.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../common/contributions.js';
import { EditorsOrder } from '../common/editor.js';
import { EditorInput } from '../common/editor/editorInput.js';
import { ITreeView, ITreeViewDescriptor, IViewDescriptorService, IViewsRegistry, ViewContainerLocation } from '../common/views.js';
import { IExplorerService } from '../contrib/files/browser/files.js';
import { IClipboardService } from '../../platform/clipboard/common/clipboardService.js';
import { IConfigurationService, ConfigurationTarget } from '../../platform/configuration/common/configuration.js';
import { IFileDialogService } from '../../platform/dialogs/common/dialogs.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';
import { ResolvedKeybindingItem } from '../../platform/keybinding/common/resolvedKeybindingItem.js';
import { IExtensionGalleryService } from '../../platform/extensionManagement/common/extensionManagement.js';
import { ISCMResource, ISCMService } from '../contrib/scm/common/scm.js';
import { IExtension, IExtensionsWorkbenchService } from '../contrib/extensions/common/extensions.js';
import { IWorkbenchExtensionEnablementService, EnablementState } from '../services/extensionManagement/common/extensionManagement.js';
import { IEditorGroupsService } from '../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { IExtensionService } from '../services/extensions/common/extensions.js';
import { IWorkbenchLayoutService, Parts, Position } from '../services/layout/browser/layoutService.js';
import { IAuxiliaryWindow, IAuxiliaryWindowService } from '../services/auxiliaryWindow/browser/auxiliaryWindowService.js';
import { IViewsService } from '../services/views/common/viewsService.js';
import { IWorkingCopyHistoryEntry, IWorkingCopyHistoryService } from '../services/workingCopy/common/workingCopyHistory.js';
import { IKeybindingEditingService } from '../services/keybinding/common/keybindingEditing.js';
import { IOverlayWebview, IWebviewService } from '../contrib/webview/browser/webview.js';

const workingCopyHistory = (accessor: ServicesAccessor) => accessor.get(IWorkingCopyHistoryService);

// BEGIN ROCKETBRAIN WORKBENCH
interface IntentionTextEdit {
	resource: { toString(): string; path?: string };
	textEdit?: { range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }; text: string };
}
interface IntentionActionItem {
	action?: { title: string; edit?: { edits: readonly IntentionTextEdit[] }; command?: { id: string } };
	provider?: { resolveCodeAction?: unknown };
	resolve?(token: CancellationTokenSource['token']): Promise<unknown>;
}
let toggleIntentionPreview: (() => boolean) | undefined;

type WorkspaceMode = 'java' | 'database';
type ViewingMode = 'fullscreen' | 'distraction' | 'presentation' | 'zen' | 'compact';
type ToolWindowPart = Parts.SIDEBAR_PART | Parts.AUXILIARYBAR_PART | Parts.PANEL_PART;
type StretchDirection = 'left' | 'right' | 'up' | 'down';
type ToolWindowDestination = 'left' | 'right' | 'top' | 'bottom';
type MainMenuPlacement = 'hamburger' | 'merge' | 'above';
type NavigationBarPlacement = 'top' | 'status' | 'hidden';
interface NavigationBarSymbol {
	name: string;
	kind?: number;
	range: { start: { line: number; character: number }; end: { line: number; character: number } };
	selectionRange?: { start: { line: number; character: number } };
	children?: NavigationBarSymbol[];
}
// VS Code DocumentSymbol kinds: Method, Property, Field, Constructor, Function.
const navigationBarMemberKinds = new Set([5, 6, 7, 8, 11]);
interface RocketbrainQuickListItem { command?: string; separator?: true }
interface RocketbrainQuickList { id: string; name: string; description: string; items: RocketbrainQuickListItem[] }
const quickListsSetting = 'rocketbrain.workbench.quickLists';
const quickListCommandPrefix = 'rocketbrain.quickList.open.';
type FileColorAssociation = { scopeId: string; color: string };
type FileColorsState = { enabled: boolean; editorTabs: boolean; associations: FileColorAssociation[] };
const defaultFileColors = (): FileColorsState => ({ enabled: true, editorTabs: true, associations: [] });
function readFileColors(value: string | null | undefined): FileColorsState {
	if (!value || value.length > 8192) return defaultFileColors();
	let raw: unknown;
	try { raw = JSON.parse(value); } catch { return defaultFileColors(); }
	if (!raw || typeof raw !== 'object') return defaultFileColors();
	const state = raw as Partial<FileColorsState>;
	if (typeof state.enabled !== 'boolean' || typeof state.editorTabs !== 'boolean' ||
		!Array.isArray(state.associations) || state.associations.length > 24) return defaultFileColors();
	const associations: FileColorAssociation[] = [], seen = new Set<string>();
	for (const item of state.associations) {
		if (!item || typeof item !== 'object' || typeof item.scopeId !== 'string' ||
			!(item.scopeId === 'files' || /^scope:[A-Za-z0-9_-]{1,80}$/.test(item.scopeId)) ||
			seen.has(item.scopeId) || typeof item.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(item.color)) {
			return defaultFileColors();
		}
		seen.add(item.scopeId); associations.push({ scopeId: item.scopeId, color: item.color.toLowerCase() });
	}
	return { enabled: state.enabled, editorTabs: state.editorTabs, associations };
}
const copyFileColors = (state: FileColorsState): FileColorsState => ({ ...state,
	associations: state.associations.map(item => ({ ...item })) });
const quickListActionNumber = (index: number): string => index < 10 ? String(index) : String.fromCharCode(65 + index - 10);
function readQuickLists(value: unknown): RocketbrainQuickList[] {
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
const mainMenuPlacementStorageKey = 'rocketbrain.workbench.mainMenuPlacement.v1';
const navigationBarPlacementStorageKey = 'rocketbrain.workbench.navigationBarPlacement.v1';
const navigationBarShowMembersStorageKey = 'rocketbrain.workbench.navigationBarShowMembers.v1';
const keepPopupsOpenForToggleItemsStorageKey = 'rocketbrain.workbench.keepPopupsOpenForToggleItems.v1';
const hideToolWindowsOnEditorTabDoubleClickStorageKey = 'rocketbrain.workbench.hideToolWindowsOnEditorTabDoubleClick.v1';
type ProjectToolWindowViewMode = 'dock-pinned' | 'dock-unpinned' | 'undock' | 'float' | 'window';
type ProjectOptionGroup = 'behavior' | 'appearance' | 'sortBy';
interface ProjectOptionSnapshot {
	viewMode: string;
	groups: Record<ProjectOptionGroup, {
		id: string; label: string; kind: 'checkbox' | 'radio'; checked: boolean; enabled: boolean;
	}[]>;
}
const projectToolWindowViewModes: readonly { id: ProjectToolWindowViewMode; label: string }[] = [
	{ id: 'dock-pinned', label: 'Dock Pinned' },
	{ id: 'dock-unpinned', label: 'Dock Unpinned' },
	{ id: 'undock', label: 'Undock' },
	{ id: 'float', label: 'Float' },
	{ id: 'window', label: 'Window' },
];
const projectToolWindowViewModeStorageKey = 'rocketbrain.workbench.projectToolWindowViewMode.v1';
const projectGroupTabsStorageKey = 'rocketbrain.workbench.projectGroupTabs.v1';
const projectRemovedFromSidebarStorageKey = 'rocketbrain.workbench.projectRemovedFromSidebar.v1';
const projectViews = [
	{ id: 'project', label: 'Project' },
	{ id: 'packages', label: 'Packages' },
	{ id: 'projectFiles', label: 'Project Files' },
	{ id: 'openFiles', label: 'Open Files' },
] as const;
type ProjectViewId = string;
const projectDetachedOpenStorageKey = 'rocketbrain.workbench.projectDetachedOpen.v1';
const projectDetachedBoundsStorageKey = 'rocketbrain.workbench.projectDetachedBounds.v1';
const databaseToolWindowViewModeStorageKey = 'rocketbrain.workbench.databaseToolWindowViewMode.v1';
const databaseDetachedOpenStorageKey = 'rocketbrain.workbench.databaseDetachedOpen.v1';
const databaseDetachedBoundsStorageKey = 'rocketbrain.workbench.databaseDetachedBounds.v1';
const runToolWindowViewModeStorageKey = 'rocketbrain.workbench.runToolWindowViewMode.v1';
const runDetachedOpenStorageKey = 'rocketbrain.workbench.runDetachedOpen.v1';
const runDetachedBoundsStorageKey = 'rocketbrain.workbench.runDetachedBounds.v1';
type DetachedProjectMode = 'undock' | 'float' | 'window';
interface ProjectDetachedHost {
	mode: DetachedProjectMode;
	treeView: ITreeView;
	nativeContainer: HTMLElement;
	root: HTMLElement;
	body: HTMLElement;
	auxiliary?: IAuxiliaryWindow;
	listeners: DisposableStore;
	restoreTreeMethods: () => void;
}
interface ResultsWindowHost {
	token: string;
	focusOnReady: boolean;
	auxiliary: IAuxiliaryWindow;
	webview: IOverlayWebview;
	listeners: DisposableStore;
	root: HTMLElement;
}
interface ProjectSpacePreview {
	key: string;
	text: string;
	token: number;
	root: HTMLElement;
	close: (notifyExtension: boolean) => void;
	focus: () => void;
}
interface JavaUsagesPopup {
	id: number;
	revision: number;
	root: HTMLElement;
	close: (notifyExtension: boolean) => void;
	update: (payload: JavaUsagesPopupUpdate) => boolean;
}
interface JavaUsagesPopupUpdate {
	id: number;
	revision: number;
	busy: boolean;
	title: string;
	placeholder: string;
	buttons: { id: string; label: string; hidden: boolean }[];
	items: { kind: 'usage' | 'more' | 'empty'; label: string; description: string; detail: string }[];
}
interface RunDetachedSnapshot {
	revision: number;
	unchanged?: boolean;
	preferred?: string;
	sessions?: { id: string; label: string; state: string; output: string; canStop: boolean; canRerun: boolean }[];
}
interface RunDetachedHost {
	mode: DetachedProjectMode;
	root: HTMLElement;
	auxiliary?: IAuxiliaryWindow;
	listeners: DisposableStore;
	sessions: HTMLSelectElement;
	status: HTMLElement;
	output: HTMLElement;
	stop: HTMLButtonElement;
	rerun: HTMLButtonElement;
	selectedId?: string;
	snapshot?: RunDetachedSnapshot;
	revision?: number;
	timer?: number;
	refreshing?: boolean;
}
type LayoutPreference = 'default' | 'custom';
interface ModeLayoutSnapshot {
	locations: Record<string, ViewContainerLocation>;
	viewLocations: Record<string, ViewContainerLocation>;
	outlineContainer?: string;
	visible: Partial<Record<'sidebar' | 'auxiliary' | 'panel', string>>;
	parts: Record<'sidebar' | 'auxiliary' | 'panel', boolean>;
	structureVisible: boolean;
	projectViewMode?: ProjectToolWindowViewMode;
	projectDetachedOpen?: boolean;
	panelPosition?: Position;
	sideBarPosition?: Position;
	sizes?: Partial<Record<'sidebar' | 'auxiliary' | 'panel', { width: number; height: number }>>;
}
interface NamedLayout {
	id: string;
	name: string;
	mode: WorkspaceMode;
	snapshot: ModeLayoutSnapshot;
}
interface FocusViewSnapshot {
	visible: Map<Parts, boolean>;
	centered: boolean;
	fullscreen: boolean;
	fontZoomSteps: number;
}

interface WorkbenchAction {
	label: string;
	icon: string;
	category?: string;
	command?: string;
	enabled?: () => boolean;
	run?: () => void | Promise<unknown>;
	button?: HTMLButtonElement;
	primary?: boolean;
	compact?: boolean;
	pressed?: () => boolean;
	open?: () => Promise<void>;
	contextMenu?: (button: HTMLButtonElement, point?: { x: number; y: number }) => void;
	dragTarget?: { id: string; kind: 'view' | 'container' };
}

interface DialogField {
	name: string;
	label: string;
	type: 'text' | 'password' | 'number' | 'checkbox' | 'select';
	value?: string | boolean;
	placeholder?: string;
	required?: boolean;
	maxLength?: number;
	options?: { label: string; value: string }[];
	disabled?: boolean;
}

interface DialogRequest {
	title: string;
	description?: string;
	fields: DialogField[];
	actions: { id: string; label: string; primary?: boolean }[];
}

interface DialogResult {
	action: string;
	values: Record<string, string | boolean>;
}

interface ConfirmDropRequest {
	schema: string;
	name: string;
	kind: 'table' | 'view';
	sql: string;
	provider: string;
}

interface ConfirmDropResponse {
	action: 'ok' | 'console' | 'cancel';
	sql: string;
}

interface CreateDatabaseObjectRequest {
	kind: 'database' | 'schema' | 'view';
	schema: string;
	provider: string;
}

interface CreateDatabaseObjectResponse {
	action: 'ok' | 'cancel';
	name: string;
	sourceText: string;
	sql: string;
}

interface ExecuteRoutineRequest {
	object: { schema: string; name: string; kind: 'function' | 'procedure' };
	parameters: { name: string; mode: string; type: string; kind: string }[];
	returns?: { type: string; kind: string };
	sql: string;
	account: string;
	sqlDataAccess?: string;
}

interface ExecuteRoutineResponse {
	action: 'ok' | 'cancel';
	inputs: { kind: string; value?: string }[];
	sql: string;
}

type CloneProvider = 'url' | 'github' | 'githubEnterprise' | 'gitlab';
type CloneCommandResult = { status: string; code?: string; message?: string; destination?: string; accountLabel?: string;
	repositories?: { name: string; url: string }[];
	accountId?: string;
	reason?: string; expectedJavaRoots?: number; observedJavaRoots?: number; unobservedJavaRoots?: number;
	completeness?: 'partial';
	reviewedModules?: number; observedModules?: number; unobservedReviewedModules?: number; noNewJdtComponent?: boolean;
	accounts?: { provider: CloneProvider; server: string; accountLabel: string; accountId?: string;
		id?: string; defaultForProject?: boolean }[];
	phase?: string; percent?: number; truncated?: boolean; searched?: boolean; requiresContinuation?: boolean;
	page?: number; nextPage?: number;
	model?: string; safeMode?: boolean; projectKind?: 'folder' | 'default' | 'none';
	diagnostic?: { phase?: string; category?: string; httpStatus?: number; exitCode?: number; code?: string } };

const cloneFailureStages: Record<string, string> = {
	'account-validation': 'Account setup',
	'account-credential': 'Account credentials',
	'account-identity': 'Account sign-in',
	'account-persistence': 'Save account',
	'account-list': 'Saved accounts',
	'repository-credential': 'Repository credentials',
	'repository-list': 'Repository list',
	'repository-search': 'Repository search',
	'credential-preparation': 'Clone credentials',
	'git-clone': 'Git clone',
	'publish': 'Place cloned folder',
	'datagrip-open': 'Open DataGrip project',
	'project-open': 'Open project',
	'java-project-import': 'Import Java project'
};

const cloneFailureReasons: Record<string, string> = {
	'authentication': 'Authentication failed. Reconnect the account or check its token.',
	'sso-authorization': 'Authorize the selected token or SSH key for the organization in GitHub SSO, then retry.',
	'authorization-or-rate-limit': 'Access was denied or an API limit was reached. Check permissions and rate limits.',
	'transport': 'The server could not be reached. Check network and proxy settings.',
	'server': 'The server did not complete the request.',
	'credential-store': 'Saved credentials could not be read.',
	'account-state': 'Account details could not be saved.',
	'invalid-input': 'Check the account server and token.',
	'invalid-response': 'The server did not return usable account details.',
	'repository-access': 'The repository was not found or this account cannot access it.',
	'certificate': 'The Git server certificate could not be verified.',
	'submodule': 'A required submodule could not be cloned.',
	'filesystem': 'The cloned folder could not be placed at its destination.',
	'import-error': 'The Java project import did not complete. Review Java Projects.',
	'unexpected-result': 'The next step did not return a usable result.',
	'unexpected': 'This step could not be completed.',
	'unknown': 'This step could not be completed.'
};

const cloneSafeValidationMessages = new Set([
	'Choose a repository source.',
	'Enter a valid repository URL.',
	'Use a supported repository URL without embedded credentials.',
	'Use an HTTPS, SSH, or local repository path.',
	'Choose an absolute destination folder.',
	'Choose a project folder below a drive root.',
	'Shallow history must be 1 to 1000000 commits.',
	'Choose whether to clone submodules.',
	'Enter the GitHub Enterprise server.',
	'Use GitHub Enterprise for a custom GitHub server.',
	'Use an HTTPS or SSH repository URL on the selected account server.',
	'A token can only be used with HTTPS on its selected account server.',
	'Use an HTTPS server address without credentials or a path.',
	'Account tokens require an HTTPS repository URL.',
	'Choose a Git executable file.',
	'Choose the Git executable in WSL.',
	'Choose a valid WSL Git executable path.',
	'Choose a destination in the selected WSL distribution.'
]);

function cloneFailureText(result: CloneCommandResult, fallback: string): string {
	const phase = result.diagnostic?.phase;
	if (phase && Object.hasOwn(cloneFailureStages, phase)) {
		const category = result.diagnostic?.category;
		const reason = category && Object.hasOwn(cloneFailureReasons, category) ?
			cloneFailureReasons[category] : 'This step could not be completed.';
		return `${cloneFailureStages[phase]}: ${reason}`;
	}
	if (result.message && cloneSafeValidationMessages.has(result.message)) return result.message;
	const simpleFailures: Record<string, string> = {
		'authentication-required': 'Connect the account before browsing or cloning its repositories.',
		'token-required': 'Enter an access token for this account server.',
		'browser-auth-unavailable': 'Browser sign-in is unavailable. Use a personal access token.',
		'destination-exists': 'The destination already exists. Choose another folder.',
		'git-unavailable': 'Git could not start. Check Settings > Version Control > Git.',
		'invalid-git-path': 'Choose and test a Git executable in Settings > Version Control > Git.',
		'wsl-destination-required': 'Choose a destination in the selected WSL distribution.',
		'invalid-request': 'Check the repository URL, account server, and destination.'
	};
	return result.code && Object.hasOwn(simpleFailures, result.code) ? simpleFailures[result.code] : fallback;
}

interface DataSourceDialogState {
	sessionId?: string;
	section: 'Data Sources' | 'Drivers' | 'Data Source Templates'; tab: string;
	selectedId: string | null; driverId: string | null; selectedTemplateId?: string | null;
	selectedDriverId?: string | null;
	restricted: boolean; busy: boolean; appliedChanges: number;
	customJdbcRouteAvailable?: boolean;
	lastApply: { attempted: number; applied: number; partial: boolean; failed: boolean } | null;
	dataSources: { id: string; name: string; engine: string; dirty: boolean; created: boolean;
		hasSavedPassword: boolean; driverStatus?: 'ready' | 'missing' | 'changed' }[];
	pendingRemovals?: string[];
	pendingSessionModeChanges?: { id: string; name: string; from: string; to: string }[];
	drivers: { id: string; name: string; referenceTier: string; dialogAdapter: string | null; legacyCommand: string | null;
		rocketbrainDialogStatus: string }[];
	customDrivers?: { id: string; name: string; dirty: boolean; created: boolean }[];
	templates?: { id: string; name: string; engine: string; created: boolean }[];
	selectedTemplate?: { id: string; revision: string; name: string; engine: string;
		profile: Record<string, unknown> } | null;
	pendingTemplateRemovals?: string[];
	selectedDriver?: { profile: { id: string; name: string; driverClass: string; jar: string;
		libraries: string[]; urlTemplate: string; user: string }; revision: string | null; created: boolean;
		versions?: { id: string; name: string; driverClass: string; jar: string;
			libraries: string[]; sha256: string; classpathFingerprint: string }[];
		selectedVersion?: string | null;
		test: { ok: boolean; database?: string; serverVersion?: string; product?: string;
			problem?: { kind: string; message: string } } | null } | null;
	selected: { profile: Record<string, unknown>; revision: string | null; engine: string; passwordPolicy: string;
		hasSavedPassword: boolean; test: { ok: boolean; database?: string; serverVersion?: string } | null;
		problems: { kind: string; message: string }[]; driverStatus?: 'ready' | 'missing' | 'changed' } | null;
	schemaSelection?: { available: boolean; sourceId: string; names: string[]; selected: string[];
		truncated: boolean; dirty: boolean; note?: string } | null;
	passwordPolicies: { id: string; enabled: boolean }[];
	actions: { test: boolean; saveTemplate?: boolean; apply: boolean; ok: boolean; cancel: boolean };
	problem: { kind: string; message: string } | null;
}

interface DataSourceHomeState {
	hasProfiles: boolean;
	providers: { id: string; name: string; referenceTier: string; available: boolean;
		rocketbrainDialogStatus: string }[];
}

// The visible Complete Support entries are ordered as observed in DataGrip 2026.3.
// Two cloud entries share a documented engine family but need their own setup
// before they can be offered as usable Rocketbrain connections.
const completeDataSourceMenuEntries: readonly (readonly [label: string, family: string])[] = [
	['Amazon Aurora MySQL', 'MySQL'], ['Amazon DocumentDB', 'Amazon DocumentDB'],
	['Amazon DynamoDB', 'Amazon DynamoDB'], ['Amazon Redshift', 'Amazon Redshift'],
	['Apache Cassandra', 'Apache Cassandra'], ['Apache Derby', 'Apache Derby'],
	['Apache Hive', 'Apache Hive'], ['Azure SQL Database', 'Azure SQL Database'],
	['Azure Synapse Analytics', 'Azure SQL Database'], ['ClickHouse', 'ClickHouse'],
	['CockroachDB', 'CockroachDB'], ['Couchbase Server', 'Couchbase Query Service'],
	['DuckDB', 'DuckDB'], ['Exasol', 'Exasol'], ['Google BigQuery', 'Google BigQuery'],
	['Greenplum', 'Greenplum'], ['H2', 'H2'], ['HSQLDB', 'HSQLDB'],
	['IBM Db2 LUW', 'IBM Db2 LUW'], ['MariaDB', 'MariaDB'],
	['Microsoft SQL Server', 'Microsoft SQL Server'],
	['Microsoft SQL Server LocalDB', 'Microsoft SQL Server LocalDB'],
	['MongoDB', 'MongoDB'], ['MySQL', 'MySQL'], ['Oracle', 'Oracle'],
	['PostgreSQL', 'PostgreSQL'], ['Redis', 'Redis'], ['SQLite', 'SQLite'],
	['Snowflake', 'Snowflake'], ['Sybase ASE', 'Sybase ASE'], ['Vertica', 'Vertica']
];
const otherDataSourceMenuEntries: readonly string[] = [
	'Amazon Athena', 'Apache Ignite', 'Apache Phoenix', 'Apache Spark',
	'Databricks', 'Denodo', 'Elasticsearch', 'Firebird',
	'Google Cloud Spanner', 'IBM Informix', 'InfluxDB', 'InterSystems IRIS',
	'Mimer SQL', 'OpenEdge', 'Presto', 'SAP HANA', 'SingleStore',
	'Tarantool', 'Teradata Vantage', 'TiDB', 'TmaxTibero', 'Trino', 'YugabyteDB'
];

interface RunConfigurationDialogState {
	sessionId: string; selectedId: string | null; restricted: boolean; busy: boolean;
	configurations: { id: string; name: string; type: string; dirty: boolean; created: boolean; temporary?: boolean; invalid: boolean }[];
	selected: { id: string; type: string; name: string; projectUri: string; mainClass: string;
		projectName: string; javaHome: string; args: string[]; vmArgs: string[]; created: boolean; temporary?: boolean;
		testKind: string; className: string; methodName: string; packageName: string; taskName: string;
		buildTaskChoices: { id: string; name: string; tool: string }[];
		springProfiles: string[]; springProfileSource: string;
		environmentKeys: string[]; beforeLaunch: { tool?: string; name?: string } | null; beforeLaunchTaskId: string | null;
		beforeLaunchChoices: { id: string; name: string; tool: string }[] } | null;
	templates: { id: string; label: string; create: boolean; reason?: string }[];
	projects: { uri: string; name: string; tool: string; jdk: string | null; buildOnly: boolean }[];
	problem: { step: string; message: string } | null;
	lastApply: { attempted: number; applied: number; partial: boolean } | null;
	actions: { add: boolean; apply: boolean; ok: boolean; run: boolean; debug: boolean; saveTemporary?: boolean; cancel: boolean };
}

interface ProjectStructureDialogState {
	projects: { id: string; uri: string; root: string; name: string; tool: string; buildOnly: boolean;
		jdk: string | null; languageLevel: string | null; outputRoots: string[];
		sourceRoots: { path: string; name: string; scope: string; generated: boolean; unavailable: boolean }[];
		libraries: { name: string; path: string | null; kind: string | null }[];
		facets?: { id: string; name: string; files: { relative: string; kind: string }[];
			scanIncomplete: boolean }[];
		editableSources: boolean; revision: string }[];
	restricted: boolean; problem: string | null;
}

interface SettingField {
	key: string; label: string; kind: 'checkbox' | 'number' | 'select' | 'text';
	description: string; options?: { value: string; label: string; disabled?: boolean }[]; min?: number; max?: number;
	source?: 'layout' | 'application'; valueType?: 'boolean' | 'number';
	toggleValues?: { enabled: string; disabled: string };
}
interface SettingsPage {
	id: string; path: string[]; fields: SettingField[]; note?: string; mode?: WorkspaceMode;
	newProjectOnly?: boolean; desktopOnly?: boolean;
}
interface TodoPatternSetting { id: string; pattern: string; icon: string; caseSensitive: boolean }
interface TodoFilterSetting { name: string; patterns: string[] }
interface TodoSettingsDraft { patterns: TodoPatternSetting[]; filters: TodoFilterSetting[] }
interface DataGripFileScopeSetting { id: string; name: string; pattern: string }
interface DataGripFileScopeDraft { revision: number; scopes: DataGripFileScopeSetting[]; dirty: boolean }

type SearchEverywhereTab = 'all' | 'classes' | 'files' | 'symbols' | 'actions' | 'text' | 'git' | 'database';
type ToolbarSection = 'java' | 'database' | 'common';
type ToolbarState = { java: string[]; database: string[]; common: string[]; icons: Record<string, string> };
const toolbarStateStorageKey = 'rocketbrain.workbench.mainToolbar.v1';
type MainMenuSection = string;
type MainMenuOverride = { order: string[]; hidden: string[]; icons: Record<string, string>; titles: Record<string, string> };
type MainMenuState = Partial<Record<MainMenuSection, MainMenuOverride>>;
const mainMenuStateStorageKey = 'rocketbrain.workbench.mainMenu.v1';
const menuSeparatorPrefix = 'separator:';
let appliedMainMenuState: MainMenuState = {};
const toolbarSeparator = '--separator--';
const toolbarDefaultLabels: Record<ToolbarSection, string[]> = {
	java: ['Run Java', 'Debug Java', 'Stop'], database: ['Run SQL'],
	common: ['Search Everywhere', 'Settings', 'Check for Updates'],
};
const toolbarPopularLabels: Record<'java' | 'database', string[]> = {
	java: ['Build', 'Test', 'Rebuild Project', 'Go to Code Target', 'Find Usages'],
	database: ['New Connection', 'Open SQL Console', 'Run SQL Script…', 'Commit', 'Rollback'],
};
const toolbarIconChoices = ['tools', 'play', 'debug-alt', 'debug-stop', 'beaker', 'gear', 'plug',
	'terminal', 'file-code', 'check', 'discard', 'search', 'settings-gear', 'cloud-download',
	'folder', 'repo-clone', 'refresh', 'symbol-method', 'symbol-class', 'references',
	'list-tree', 'go-to-file', 'new-file', 'edit', 'wand', 'arrow-right', 'debug-step-into',
	'debug-step-over', 'debug-continue', 'history', 'bookmark', 'replace', 'database',
	'output', 'graph', 'save', 'table', 'notebook', 'git-commit', 'source-control'];
const defaultToolbarState = (): ToolbarState => ({
	java: [...toolbarDefaultLabels.java], database: [...toolbarDefaultLabels.database],
	common: [...toolbarDefaultLabels.common], icons: {},
});
interface SearchEverywhereRow {
	id: string; type: string; label: string; description: string; preview: string; external: boolean;
}
interface SearchEverywhereResponse {
	revision: number; stale?: boolean; recent?: boolean; items: SearchEverywhereRow[]; databaseScope?: string;
	databaseSchemas?: string[];
}
interface DatabaseSearchSchemaScope {
	revision: number; dialect: string; current: string; schemas: string[]; limited: boolean;
}

interface RunAnythingCatalogRow {
	id: string; label: string; description: string; detail: string;
	kind: 'configuration' | 'task' | 'discover' | 'configure' | 'http';
}
interface RunAnythingCatalog {
	sessionId: string; rows: RunAnythingCatalogRow[];
	directories: { label: string; detail: string; description: string; contextRoot: string }[];
	defaultDirectory?: string;
}

interface FindPreviewRow { resource: URI; line: number; column: number; text: string; }
type FindPreviewFolderQuery = ITextQuery['folderQueries'][number];
function findPreviewFolderQuery(folder: URI, config: ISearchConfiguration | undefined): FindPreviewFolderQuery {
	// Match QueryBuilder.getFolderQueryForRoot: SearchService does not add these folder settings.
	const excluded = { ...(config?.files?.exclude || {}), ...(config?.search?.exclude || {}) };
	return { folder,
		...(Object.keys(excluded).length ? { excludePattern: [{ pattern: excluded }] } : {}),
		fileEncoding: config?.files?.encoding,
		disregardIgnoreFiles: !config?.search?.useIgnoreFiles,
		disregardGlobalIgnoreFiles: !config?.search?.useGlobalIgnoreFiles,
		disregardParentIgnoreFiles: !config?.search?.useParentIgnoreFiles,
		ignoreSymlinks: !config?.search?.followSymlinks };
}
function findFileMasks(value: string): { include?: Record<string, true>; exclude?: Record<string, true>;
	filesToInclude?: string; filesToExclude?: string } {
	if (!value.trim()) return {};
	const parts = value.split(',').map(part => part.trim());
	if (parts.length > 12 || parts.some(part => !part || part.length > 80 ||
		!/^!?[\p{L}\p{N}_.*?-]+$/u.test(part) || part === '!')) {
		throw new Error('Use up to 12 comma-separated file masks such as *.java,!Test*.java.');
	}
	const positive = parts.filter(part => !part.startsWith('!'));
	const negative = parts.filter(part => part.startsWith('!')).map(part => part.slice(1));
	const globs = (patterns: string[]) => Object.fromEntries(patterns.map(pattern => [`**/${pattern}`, true])) as Record<string, true>;
	return { ...(positive.length ? { include: globs(positive), filesToInclude: positive.join(', ') } : {}),
		...(negative.length ? { exclude: globs(negative), filesToExclude: negative.join(', ') } : {}) };
}

const settingsPages: SettingsPage[] = [
	{ id: 'appearance', path: ['Appearance & Behavior', 'Appearance'], fields: [
		{ key: mainMenuPlacementStorageKey, label: 'Main menu', kind: 'select', source: 'layout',
			description: 'Choose where the main menu appears relative to the main toolbar.',
			options: [
				{ value: 'hamburger', label: 'Hide under Hamburger Button' },
				{ value: 'merge', label: 'Merge with Main Toolbar' },
				{ value: 'above', label: 'Show above Main Toolbar' },
			] },
		{ key: 'rocketbrain.workbench.compactMode', label: 'Compact mode', kind: 'checkbox', source: 'layout',
			description: 'Reduce toolbar, tool window header, and button spacing.' },
		{ key: 'rocketbrain.workbench.toolWindowBarsVisible', label: 'Show tool window bars', kind: 'checkbox', source: 'layout',
			description: 'Show the tool window buttons in the current Java or Database mode.' },
		{ key: keepPopupsOpenForToggleItemsStorageKey, label: 'Keep popups open for toggle items',
			kind: 'checkbox', source: 'layout',
			description: 'Keeps checked items open in the main menu and Project/Database tool window option menus. Escape or focus change closes them. Other context menus are not covered yet.' },
	], note: 'Theme and individual tool window sizing are not available on this page yet.' },
	{ id: 'menus-toolbars', path: ['Appearance & Behavior', 'Menus and Toolbars'], fields: [],
			note: 'Configure registered Main Menu groups and Main Toolbar actions, including action icons.' },
	{ id: 'quick-actions-popup-toolbar', path: ['Appearance & Behavior', 'Menus and Toolbars', 'Quick Actions Popup Toolbar'], mode: 'database', fields: [
		{ key: 'rocketbrain.database.dataEditor.quickActionRelatedRows', label: 'Related Rows', kind: 'checkbox',
			description: 'Show the Related Rows action for a supported selected row.' },
		{ key: 'rocketbrain.database.dataEditor.quickActionOpenUrl', label: 'Open URL', kind: 'checkbox',
			description: 'Show Open URL for an HTTP or HTTPS value in the selected cell.' },
		{ key: 'rocketbrain.database.dataEditor.quickActionOpenFile', label: 'Open File URI', kind: 'checkbox',
			description: 'Show Open File URI for a local file URI in the selected cell.' },
	], note: 'These actions appear beside a selected grid cell when Show quick actions popup toolbar is enabled.' },
	{ id: 'quick-lists', path: ['Appearance & Behavior', 'Quick Lists'], fields: [],
		note: 'Create a named popup of registered actions. Assign its shortcut in Keymap > Quick Lists.' },
	{ id: 'notifications', path: ['Appearance & Behavior', 'Notifications'], mode: 'database', fields: [
		{ key: 'rocketbrain.database.displayBalloonNotifications', label: 'Display balloon notifications',
			kind: 'checkbox', source: 'application',
			description: 'Notifications remain in the Notifications tool window when balloons are hidden.' },
		{ key: 'workbench.notifications.position', label: 'Notification location', kind: 'select', source: 'application',
			options: [{ value: 'bottom-right', label: 'Bottom right' },
				{ value: 'bottom-left', label: 'Bottom left' }, { value: 'top-right', label: 'Top right' }] },
	] },
	{ id: 'file-scopes', path: ['Appearance & Behavior', 'Scopes'], mode: 'database', fields: [],
		note: 'Local named file scopes use supported file: patterns. Shared VCS scopes and scope references are not available yet.' },
	{ id: 'file-colors', path: ['Appearance & Behavior', 'File Colors'], mode: 'database', fields: [],
		note: 'Assign local colors to attached project file scopes. Editor tabs are supported; project view colors and shared associations are not available yet.' },
	{ id: 'system-settings-datagrip', path: ['Appearance & Behavior', 'System Settings'], mode: 'database', fields: [
		{ key: 'rocketbrain.datagrip.openProjectIn', label: 'Open project in', kind: 'select',
			description: 'Choose how to open a second or subsequent DataGrip project.',
			options: [{ value: 'ask', label: 'Ask' }, { value: 'newWindow', label: 'New window' },
				{ value: 'thisWindow', label: 'Current window' }] },
	], note: 'Reopen projects on startup and the default project directory are not available yet.' },
	{ id: 'system-settings-java', path: ['Appearance & Behavior', 'System Settings'], mode: 'java', fields: [
		{ key: 'rocketbrain.java.openProjectIn', label: 'Open project in', kind: 'select',
			description: 'Choose how to open a second or subsequent Java project.',
			options: [{ value: 'ask', label: 'Ask' }, { value: 'newWindow', label: 'New window' },
				{ value: 'thisWindow', label: 'Current window' }] },
	], note: 'Reopen projects on startup and the default project directory are not available yet.' },
	{ id: 'updates', path: ['Appearance & Behavior', 'System Settings', 'Updates'], desktopOnly: true, fields: [
		{ key: 'rocketbrain.desktop.autoCheckUpdates', label: 'Check IDE updates automatically', kind: 'checkbox',
			source: 'application', description: 'Notify when a newer Rocketbrain Desktop release is available.' },
		{ key: 'rocketbrain.desktop.updateChannel', label: 'Check IDE updates for', kind: 'select',
			source: 'application', description: 'Choose which GitHub release channel is checked.',
			options: [{ value: 'installed', label: 'Installed release channel' },
				{ value: 'stable', label: 'Stable Releases' },
				{ value: 'development', label: 'Development Releases' }] },
	] },
	{ id: 'editor-general', path: ['Editor', 'General'], fields: [
		{ key: 'editor.fontSize', label: 'Font size', kind: 'number', min: 8, max: 72,
			description: 'Editor text size in pixels.' },
		{ key: 'editor.wordWrap', label: 'Soft wrap', kind: 'select', description: 'Wrap long lines in the editor.',
			options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' },
				{ value: 'wordWrapColumn', label: 'At wrap column' }, { value: 'bounded', label: 'Bounded' }] },
	] },
	{ id: 'todo', path: ['Editor', 'TODO'], mode: 'database', fields: [
		{ key: 'rocketbrain.database.todoMultiline',
			label: 'Treat the indented text on the following lines as part of the same TODO',
			kind: 'checkbox', source: 'application' },
	] },
	{ id: 'editor-smart-keys', path: ['Editor', 'General', 'Smart Keys'], mode: 'database', fields: [
		{ key: 'editor.autoClosingBrackets', label: 'Insert pair brackets (), [], {}', kind: 'checkbox',
			source: 'application', toggleValues: { enabled: 'languageDefined', disabled: 'never' },
			description: 'Use the SQL language configuration to close supported brackets. Angle brackets are not included.' },
		{ key: 'editor.autoClosingQuotes', label: 'Insert pair quote', kind: 'checkbox',
			source: 'application', toggleValues: { enabled: 'languageDefined', disabled: 'never' },
			description: 'Use the language configuration to close single and double quotes where allowed.' },
		{ key: 'editor.autoSurround', label: 'Surround selection on typing quote or brace', kind: 'checkbox',
			source: 'application', toggleValues: { enabled: 'languageDefined', disabled: 'never' },
			description: 'Use the language configuration to wrap a selection with supported quotes or brackets.' },
	], note: 'Other DataGrip Smart Keys behaviors are not available on this page yet.' },
	{ id: 'editor-inlay-hints', path: ['Editor', 'Inlay Hints'], mode: 'database', fields: [
		{ key: 'rocketbrain.sql.inlayHints.enabled', label: 'Show SQL inlay hints', kind: 'checkbox',
			source: 'application', description: 'Show supported SQL hints in DataGrip query consoles.' },
		{ key: 'rocketbrain.sql.inlayHints.insertValues', label: 'INSERT VALUES column names', kind: 'checkbox',
			source: 'application', description: 'Show column names beside values when the connected MySQL or MariaDB catalog resolves the table.' },
	], note: 'Only INSERT VALUES column names are available. Other SQL hint categories are not yet supported.' },
	{ id: 'editor-code-folding', path: ['Editor', 'General', 'Code Folding'], mode: 'database', fields: [
		{ key: 'editor.showFoldingControls', label: 'Show code folding arrows', kind: 'select', source: 'application',
			description: 'Show folding arrows in the editor gutter.' },
		{ key: 'editor.foldingImportsByDefault', label: 'Imports', kind: 'checkbox', source: 'application',
			description: 'Fold Java import sections when a file first opens.' },
	] },
	{ id: 'editor-appearance', path: ['Editor', 'General', 'Appearance'], fields: [
		{ key: 'editor.lineNumbers', label: 'Show line numbers', kind: 'select',
			description: 'Absolute and relative numbering are available. Hybrid numbering is not available yet.',
			options: [{ value: 'on', label: 'Absolute' }, { value: 'relative', label: 'Relative' },
				{ value: 'off', label: 'Off' }] },
		{ key: 'editor.guides.indentation', label: 'Show indent guides', kind: 'checkbox',
			description: 'Display vertical indentation guides in the editor.' },
		{ key: 'editor.selectionHighlight', label: 'Highlight occurrences of selected text', kind: 'checkbox',
			description: 'Highlight other occurrences of the selected text in the active file.' },
	], note: 'Caret animation, method separators, and detailed whitespace options are not available yet.' },
	{ id: 'editor-tabs', path: ['Editor', 'General', 'Editor Tabs'], fields: [
		{ key: 'workbench.editor.showTabs', label: 'Tab placement', kind: 'select',
			description: 'Place tabs at the top or hide the tab strip. Other placements are not available yet.',
			options: [{ value: 'multiple', label: 'Top' }, { value: 'none', label: 'None' }] },
		{ key: 'workbench.editor.wrapTabs', label: 'Show tabs in', kind: 'select', valueType: 'boolean',
			description: 'Arrange editor tabs in one row or multiple rows.',
			options: [{ value: 'false', label: 'One row' }, { value: 'true', label: 'Multiple rows' }] },
		{ key: 'workbench.editor.tabSizing', label: 'When one row does not fit', kind: 'select',
			description: 'Scroll the tab row or squeeze tabs to fit.',
			options: [{ value: 'fit', label: 'Scroll tabs panel' }, { value: 'shrink', label: 'Squeeze tabs' }] },
		{ key: 'workbench.editor.pinnedTabsOnSeparateRow', label: 'Show pinned tabs in a separate row', kind: 'checkbox',
			description: 'Keep pinned editor tabs above other tabs.' },
		{ key: 'workbench.editor.showIcons', label: 'Show file icon', kind: 'checkbox',
			description: 'Display file type icons in editor tabs.' },
		{ key: 'workbench.editor.enablePreview', label: 'Enable preview tab', kind: 'checkbox',
			description: 'Reuse a preview tab while browsing files.' },
	], note: 'Bottom, left, and right tab placement, tab limits, close policy, and database title options are not available yet.' },
	{ id: 'editor-code-style', path: ['Editor', 'Code Style'], fields: [
		{ key: 'editor.tabSize', label: 'Tab size', kind: 'number', min: 1, max: 16,
			description: 'Number of spaces displayed for a tab.' },
		{ key: 'editor.insertSpaces', label: 'Use spaces instead of tabs', kind: 'checkbox',
			description: 'Insert spaces when pressing Tab.' },
		{ key: 'editor.formatOnSave', label: 'Format on save', kind: 'checkbox',
			description: 'Format supported files when saving.' },
	] },
	{ id: 'java', path: ['Languages & Frameworks', 'Java'], fields: [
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
	{ id: 'build-tools-maven', path: ['Build, Execution, Deployment', 'Build Tools', 'Maven'], fields: [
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
	], note: 'Build task distribution does not change JDT import. JDT uses its embedded Maven runtime and Java engine JDK.' },
	{ id: 'build-tools-maven-runner', path: ['Build, Execution, Deployment', 'Build Tools', 'Maven', 'Runner'], fields: [
		{ key: 'rocketbrain.java.mavenRunnerJavaHome', label: 'JRE', kind: 'text',
			description: 'Absolute path to an independent JDK for Maven goals. Leave blank to use the project JDK.' },
	], note: 'This selection applies to explicit Maven goals. The JDT Maven importer still runs in the Java language engine JVM.' },
	{ id: 'build-tools-gradle', path: ['Build, Execution, Deployment', 'Build Tools', 'Gradle'], fields: [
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
	{ id: 'database', path: ['Database', 'Query Execution'], fields: [
		{ key: 'rocketbrain.database.openResultsInNewTab', label: 'Open results in a new tab', kind: 'checkbox',
			description: 'Keep each query result in a separate tab.' },
	] },
	{ id: 'database-output-results', path: ['Database', 'Query Execution', 'Output and Results'], mode: 'database', fields: [
		{ key: 'rocketbrain.database.showInternalSessionsInServices',
			label: 'Show internal sessions in Services tool window', kind: 'checkbox',
			description: 'Include the introspection connection in Services when it has its own session.' },
		{ key: 'rocketbrain.database.showResultsIn', label: 'Show results in', kind: 'select',
			description: 'Place results below the SQL statement, in Services, or in Database Output. Editor stacks each statement result below its SQL.',
			options: [
				{ value: 'editor', label: 'Editor' },
				{ value: 'services', label: 'Services tool window' },
				{ value: 'databaseOutput', label: 'Database Output tool window' },
			] },
		{ key: 'rocketbrain.database.moveFocusToToolWindowInWindowMode', label: 'Move focus to the tool window in window mode',
			kind: 'checkbox', description: 'After running a statement, focus the result tool window only when its View Mode is Window.' },
		{ key: 'rocketbrain.database.showTimestampForQueryOutput', label: 'Show timestamp for query output',
			kind: 'checkbox', description: 'Show the local date and time in the Database Output log.' },
		{ key: 'rocketbrain.database.openToolWindowAfterQueryExecution', label: 'Open tool window after query execution',
			kind: 'select', description: 'Choose which SQL executions automatically reveal the selected results tool window.',
			options: [
				{ value: 'allOutput', label: 'All output' },
				{ value: 'queryOutputErrorsAndResultSets', label: 'Query output, errors, and result sets' },
				{ value: 'errorsAndResultSets', label: 'Errors and result sets' },
				{ value: 'resultSets', label: 'Result sets' },
				{ value: 'never', label: 'Never' },
			] },
		{ key: 'rocketbrain.database.activateOutputOnlyForSelectedFile', label: 'Activate the output pane only for the selected file',
			kind: 'checkbox', description: 'Keep the selected SQL console in Database Output while another query finishes.' },
	], note: 'Results in Editor use the active SQL file. Database Output logs remain in the tool window.' },
	{ id: 'version-control', path: ['Version Control', 'Directory Mappings'], fields: [],
		note: 'Attached directories can be mapped to their Git repositories here.' },
	{ id: 'git', path: ['Version Control', 'Git'], fields: [
		{ key: 'rocketbrain.git.executablePath', label: 'Path to Git executable', kind: 'text',
			source: 'application', description: 'Leave blank to detect Git on PATH. WSL Git can be selected for a WSL project.' },
	] },
	{ id: 'github-accounts', path: ['Version Control', 'GitHub'], mode: 'java', fields: [
		{ key: 'rocketbrain.github.cloneUsingSsh', label: 'Clone git repositories using ssh',
			kind: 'checkbox', source: 'application',
			description: 'Use SSH when cloning repositories selected from a GitHub account.' },
	] },
	{ id: 'data-editor-viewer', path: ['Database', 'Data Editor and Viewer'], fields: [
		{ key: 'rocketbrain.database.dataEditor.pageSize', label: 'Page size', kind: 'select', valueType: 'number',
			description: 'Rows loaded when opening a MySQL or MariaDB table. Changes apply to newly opened tables.',
			options: [25, 50, 100, 200, 500].map(value => ({ value: String(value), label: String(value) })) },
		{ key: 'rocketbrain.database.dataEditor.inEditorPagingByDefault', label: 'Enable paging in in-editor results by default',
			kind: 'checkbox', description: 'Show captured-row page controls on each newly opened in-editor query result grid. Existing results retain their paging choice.' },
		{ key: 'rocketbrain.database.dataEditor.paginationPosition', label: 'Position of the grid pagination control',
			kind: 'select', description: 'Place table and query result page controls in the selected location.',
			options: [
				{ value: 'gridBottom', label: 'Grid bottom (floating)' },
				{ value: 'gridBottomLeft', label: 'Grid bottom left (floating)' },
				{ value: 'gridBottomRight', label: 'Grid bottom right (floating)' },
				{ value: 'toolbar', label: 'Data editor toolbar' },
			] },
		{ key: 'rocketbrain.database.dataEditor.filterHistorySize', label: 'Filter history size', kind: 'number', min: 0, max: 100,
			description: 'Maximum recently used WHERE and ORDER BY conditions retained per table in this result view. Zero clears its history.' },
		{ key: 'rocketbrain.database.dataEditor.localFilterByDefault', label: 'Enable local filter by default', kind: 'checkbox',
			description: 'Turn on the loaded-row filter for each newly opened grid. Already open grids keep their selected state.' },
		{ key: 'rocketbrain.database.dataEditor.sortViaOrderBy', label: 'Sort via ORDER BY', kind: 'checkbox',
			description: 'Use server ORDER BY when a new table grid starts. Turn off to sort loaded rows locally until changed in that grid.' },
		{ key: 'rocketbrain.database.dataEditor.submitChangesImmediately', label: 'Submit changes immediately', kind: 'checkbox',
			description: 'Submit a completed single-cell edit when no other local changes are pending. Manual Tx still needs Commit.' },
		{ key: 'rocketbrain.database.dataEditor.showQuickActionsPopupToolbar', label: 'Show quick actions popup toolbar for grid cells', kind: 'checkbox',
			description: 'Show context actions beside the selected grid cell.' },
		{ key: 'rocketbrain.database.dataEditor.customizeQuickActionsPopupToolbar', label: 'Enable customization of the quick actions popup toolbar', kind: 'checkbox',
			description: 'Offer Customize This Toolbar from the popup. Configure the actions under Appearance & Behavior > Menus and Toolbars.' },
	], note: 'Table grids use server paging. Query result grids page through rows captured by the current execution.' },
	{ id: 'sql-format', path: ['Database', 'SQL Formatting'], fields: [
		{ key: 'rocketbrain.sql.formatting.style', label: 'Layout', kind: 'select',
			description: 'Choose expanded or compact SQL layout.',
			options: [{ value: 'expanded', label: 'Expanded' }, { value: 'compact', label: 'Compact' }] },
		{ key: 'rocketbrain.sql.formatting.keywordCase', label: 'Keyword case', kind: 'select',
			description: 'Case used for SQL keywords when formatting.',
			options: [{ value: 'preserve', label: 'Preserve' }, { value: 'upper', label: 'Uppercase' },
				{ value: 'lower', label: 'Lowercase' }] },
	] },
	{ id: 'keymap', path: ['Keymap'], fields: [] },
	{ id: 'advanced-settings', path: ['Advanced Settings'], fields: [
		{ key: hideToolWindowsOnEditorTabDoubleClickStorageKey,
			label: "Perform 'Hide All Tool Windows' / 'Restore Windows' with double-click on editor tab",
			kind: 'checkbox', source: 'layout',
			description: 'Editor Tabs: double-click a file tab to hide or restore the visible tool windows.' },
	], note: 'Other advanced options are not available yet.' },
	{ id: 'plugins', path: ['Plugins'], fields: [] },
];

const shellStyles = ''; // ROCKETBRAIN WORKBENCH CSS
const modeKey = 'rocketbrain.workspaceMode';
// The pinned Code OSS MouseTargetType.GUTTER_GLYPH_MARGIN value is 2.
const javaGutterGlyphMargin = 2;
// The pinned GlyphMarginLane.Left value is 1; breakpoints use Right (3).
const javaGutterRunLane = 1;
const javaGutterRunClass = 'codicon-rocketbrain-java-main';
let javaGutterTargets: { uri: string; labels: Map<number, string> } | undefined;
let javaGutterRevision = 0;
let javaGutterOnTargetsChanged: (() => void) | undefined;
CommandsRegistry.registerCommand('rocketbrain.desktop.javaGutterTargets', (_accessor, payload: unknown) => {
	const value = payload as { uri?: unknown; targets?: unknown; revision?: unknown } | undefined;
	if (typeof value?.uri !== 'string' || value.uri.length > 8192 || !value.uri.startsWith('file:') ||
		!Array.isArray(value.targets) || value.targets.length > 128 ||
		typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) ||
		value.revision < javaGutterRevision) return false;
	const labels = new Map<number, string>();
	for (const target of value.targets) {
		if (!Number.isSafeInteger(target?.line) || target.line < 0 || target.line > 1000000 ||
				typeof target.label !== 'string' || target.label.length > 120) return false;
		labels.set(target.line + 1, target.label);
	}
	javaGutterRevision = value.revision;
	javaGutterTargets = { uri: value.uri, labels };
	javaGutterOnTargetsChanged?.();
	return true;
});
const firstRunKey = 'rocketbrain.workbench.firstRunComplete.v1';
const firstRunModeKey = (mode: WorkspaceMode): string => `rocketbrain.workbench.firstRunComplete.${mode}.v1`;
function firstRunCompleted(storage: Storage | undefined, mode: WorkspaceMode): boolean {
	const value = storage?.getItem(firstRunModeKey(mode));
	return value === 'true' || (value === null && storage?.getItem(firstRunKey) === 'true');
}
const projectContainer = 'workbench.view.extension.rocketbrain';
const databaseContainer = 'workbench.view.extension.rocketbrain-database';
const javaToolsContainer = 'workbench.view.extension.rocketbrain-java-tools';
const mavenContainer = 'workbench.view.extension.rocketbrain-maven-tools';
const gradleContainer = 'workbench.view.extension.rocketbrain-gradle-tools';
const javaRunContainer = 'workbench.view.extension.rocketbrain-java-run';
const javaDebugContainer = 'workbench.view.extension.rocketbrain-java-debug';
const documentationContainer = 'workbench.view.extension.rocketbrain-java-documentation';
const todoContainer = 'workbench.view.extension.rocketbrain-db-todo';
const dbDocumentationContainer = 'workbench.view.extension.rocketbrain-db-documentation';
const gitLogContainer = 'workbench.view.extension.rocketbrain-git-log';
const gitCommitContainer = 'workbench.view.extension.rocketbrain-git-commit';
const infrastructureContainer = 'workbench.view.extension.rocketbrain-infrastructure';
const filesContainer = 'workbench.view.extension.rocketbrain-database-files';
const nativeFilesContainer = 'workbench.view.explorer';
const databaseFilesView = 'rocketbrain.dbFiles';
const debugContainer = 'workbench.view.debug';
const resultsContainer = 'workbench.view.extension.rocketbrain-query-panel';
const dbServicesContainer = 'workbench.view.extension.rocketbrain-db-services-panel';
const sourceControlContainer = 'workbench.view.scm';
const toolWindowsMenu = MenuId.for('RocketbrainToolWindowsMenu');
const fileNewMenu = MenuId.for('RocketbrainFileNewMenu');
const fileNewProjectsSetupMenu = MenuId.for('RocketbrainFileNewProjectsSetupMenu');
const fileManageIdeSettingsMenu = MenuId.for('RocketbrainFileManageIdeSettingsMenu');
const cacheRecoveryMenu = MenuId.for('RocketbrainCacheRecoveryMenu');
const codeMenu = MenuId.for('RocketbrainCodeMenu');
const refactorMenu = MenuId.for('RocketbrainRefactorMenu');
const refactorExtractMenu = MenuId.for('RocketbrainRefactorExtractMenu');
const buildMenu = MenuId.for('RocketbrainBuildMenu');
const toolsMenu = MenuId.for('RocketbrainToolsMenu');
const gitMenu = MenuId.for('RocketbrainGitMenu');
const vcsMenu = MenuId.for('RocketbrainVcsMenu');
const findMenu = MenuId.for('RocketbrainFindMenu');
const bookmarksMenu = MenuId.for('RocketbrainBookmarksMenu');
const windowMenu = MenuId.for('RocketbrainWindowMenu');
const editorTabsMenu = MenuId.for('RocketbrainEditorTabsMenu');
const activeToolWindowMenu = MenuId.for('RocketbrainActiveToolWindowMenu');
const layoutsMenu = MenuId.for('RocketbrainLayoutsMenu');
const quickSwitchSchemeMenu = MenuId.for('RocketbrainQuickSwitchSchemeMenu');
const mainMenuPlacementMenu = MenuId.for('RocketbrainMainMenuPlacementMenu');
const navigationBarPlacementMenu = MenuId.for('RocketbrainNavigationBarPlacementMenu');
const statusBarWidgetsMenu = MenuId.for('RocketbrainStatusBarWidgetsMenu');
const toolWindowParts = [Parts.SIDEBAR_PART, Parts.AUXILIARYBAR_PART, Parts.PANEL_PART] as const;
const toolWindowLocations = {
	[Parts.SIDEBAR_PART]: ViewContainerLocation.Sidebar,
	[Parts.AUXILIARYBAR_PART]: ViewContainerLocation.AuxiliaryBar,
	[Parts.PANEL_PART]: ViewContainerLocation.Panel,
};
const layoutContainerIds = [projectContainer, databaseContainer, javaToolsContainer, mavenContainer, gradleContainer, javaRunContainer,
	javaDebugContainer, documentationContainer, dbDocumentationContainer, todoContainer, gitLogContainer, gitCommitContainer, infrastructureContainer,
	filesContainer, debugContainer, resultsContainer, sourceControlContainer];
const layoutViewIds = ['outline', databaseFilesView, 'rocketbrain.bookmarks.view', 'workbench.panel.output',
	'rocketbrain.java.runTool', 'rocketbrain.java.testResults', 'rocketbrain.java.debugTool',
	'rocketbrain.java.documentation', 'rocketbrain.db.documentation', 'rocketbrain.todo.view',
	'rocketbrain.gitLog', 'rocketbrain.gitCommit', 'rocketbrain.java.findResults', 'workbench.panel.markers.view',
	'rocketbrain.java.servicesTool', 'rocketbrain.dbServices',
	'terminal', 'rocketbrain.agentSessions.view'];
const stateKeys = new Set([
	modeKey, 'isWorkspaceTrusted', 'workspaceFolderCount', 'inDebugMode',
	'gitOpenRepositoryCount',
	'rocketbrain.sqlToolbarRunnable', 'rocketbrain.sqlToolbarPendingTransaction',
	'rocketbrain.databaseQuickStart',
]);
const modeStateKeys = new Set([modeKey]);
const viewingModeStateKeys = new Set(['isFullscreen', 'inZenMode']);

// Desktop exposes project, editor and database tools. Keep Code OSS engines available
// to their callers while dropping product-specific commands from native user routes.
const desktopExcludedCommands = new Set([
	'workbench.action.showcommands',
	'workbench.view.extensions', 'workbench.extensions.installwasm',
	'workbench.action.openaccountsmenu', 'workbench.action.manageaccountpreferences',
	'workbench.action.managetrustedextensionsforaccount', 'workbench.action.configuretrustedextensionauthaccess',
	'workbench.action.togglecommandcenter',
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
	'MenubarSelectionMenu', 'MenubarTerminalMenu',
]);

function desktopCommandAvailable(id: string): boolean {
	const command = id.toLowerCase();
	return !desktopExcludedCommands.has(command) && !desktopExcludedCommandPrefixes.some(prefix => command.startsWith(prefix));
}

// Filter at registry lookup so startup calls and listings agree. The built-in
// Settings command must register first; publishing a synthetic descriptor before
// that registration makes Code OSS reject its own command as a duplicate.
const nativeCommand = CommandsRegistry.getCommand.bind(CommandsRegistry);
CommandsRegistry.getCommand = id => id === 'workbench.action.openSettings' && nativeCommand(id)
	? { id, handler: (accessor, query?: string) => {
		const key = typeof query === 'string' && query.startsWith('@id:') ? query.slice(4) : undefined;
		return key ? accessor.get(ICommandService).executeCommand('rocketbrain.desktop.settingsDialog', { settingKey: key })
			: accessor.get(ICommandService).executeCommand('rocketbrain.desktop.settingsDialog');
	} }
	: desktopCommandAvailable(id) ? nativeCommand(id) : undefined;

CommandsRegistry.registerCommand('rocketbrain.desktop.previewIntention', accessor => {
	const widget = accessor.get(IActionWidgetService);
	if (!widget.isVisible) return false;
	// The native preview command accepts the action and can execute command-only
	// providers. Toggle only Rocketbrain's read-only side panel while the list stays open.
	return toggleIntentionPreview?.() ?? false;
});

const nativeMenuItems = MenuRegistry.getMenuItems.bind(MenuRegistry);
let collectStatusBarWidgetMenuItems: (() => ReturnType<typeof nativeMenuItems>) | undefined;
const nativeViewToolGroups = new Set(['3_sidebar', '4_auxbar', '5_panel']);
const movedFindCommands = new Set(['actions.find', 'editor.action.startFindReplaceAction',
	'workbench.action.findInFiles', 'workbench.action.replaceInFiles']);
const defaultDesktopMenuItems = (menu: Parameters<typeof nativeMenuItems>[0]) =>
	((typeof menu === 'string' ? menu : menu.id) === statusBarWidgetsMenu.id
		? (collectStatusBarWidgetMenuItems?.() ?? [])
		: nativeMenuItems(menu))
	.filter(item => menu !== MenuId.MenubarFileMenu ||
		('submenu' in item || !['workbench.action.files.newUntitledFile',
			'workbench.action.files.openFolder'].includes(item.command.id)))
	.filter(item => menu !== MenuId.MenubarViewMenu ||
		(!nativeViewToolGroups.has(item.group ?? '') &&
			('submenu' in item || item.command.id !== 'workbench.action.openView')))
	.filter(item => menu !== MenuId.MenubarAppearanceMenu ||
		('submenu' in item || !['workbench.action.toggleStatusbar', 'workbench.action.toggleMenuBar',
			'breadcrumbs.toggle'].includes(item.command.id)))
	.filter(item => menu !== MenuId.MenubarEditMenu ||
		('submenu' in item || !movedFindCommands.has(item.command.id)))
	.filter(item => 'submenu' in item ? !desktopExcludedSubmenus.has(
		typeof item.submenu === 'string' ? item.submenu : item.submenu.id) : desktopCommandAvailable(item.command.id))
	.map(item => 'command' in item && item.alt && !desktopCommandAvailable(item.alt.id) ? { ...item, alt: undefined } : item)
	.map(item => menu === MenuId.MenubarMainMenu && 'submenu' in item && item.submenu === MenuId.MenubarGoMenu
		? { ...item, title: 'Navigate' } : item);

type DesktopMenuItem = ReturnType<typeof defaultDesktopMenuItems>[number];
const mainMenuId = (menu: MenuId | undefined): string => !menu ? '' : typeof menu === 'string' ? menu : menu.id;
const mainMenuSectionKey = (menu: MenuId): MainMenuSection => menu === MenuId.MenubarViewMenu ? 'view'
	: menu === MenuId.MenubarAppearanceMenu ? 'appearance' : mainMenuId(menu);
const menuItemKey = (item: DesktopMenuItem): string => 'submenu' in item
	? `submenu:${mainMenuId(item.submenu)}` : `command:${item.command.id}`;
const menuItemTitle = (item: DesktopMenuItem): string => {
	const title = 'submenu' in item ? item.title : item.command.title;
	return typeof title === 'string' ? title : title?.value || menuItemKey(item);
};
let cachedMainMenuSections: { key: MainMenuSection; label: string; menu: MenuId }[] | undefined;
let cachedMainMenuCatalog: Map<string, DesktopMenuItem> | undefined;
let cachedMainMenuTitles: Map<string, Set<string>> | undefined;
MenuRegistry.onDidChangeMenu(() => {
	cachedMainMenuSections = undefined; cachedMainMenuCatalog = undefined; cachedMainMenuTitles = undefined;
});
const mainMenuSections = (): { key: MainMenuSection; label: string; menu: MenuId }[] => {
	if (cachedMainMenuSections) return cachedMainMenuSections;
	const visibleTopLevel = new Set(defaultDesktopMenuItems(MenuId.MenubarMainMenu)
		.filter((item): item is Extract<DesktopMenuItem, { submenu: MenuId }> => 'submenu' in item)
		.map(item => mainMenuId(item.submenu)));
	const roots = [
		{ label: 'File', menu: MenuId.MenubarFileMenu },
		{ label: 'Edit', menu: MenuId.MenubarEditMenu },
		{ label: 'View', menu: MenuId.MenubarViewMenu },
		{ label: 'Navigate', menu: MenuId.MenubarGoMenu },
		{ label: 'Code', menu: codeMenu },
		{ label: 'Refactor', menu: refactorMenu },
		{ label: 'Build', menu: buildMenu },
		{ label: 'Run', menu: MenuId.MenubarDebugMenu },
		{ label: 'Tools', menu: toolsMenu },
		{ label: 'VCS', menu: vcsMenu },
		{ label: 'Git', menu: gitMenu },
		{ label: 'Window', menu: windowMenu },
		{ label: 'Help', menu: MenuId.MenubarHelpMenu },
	];
	const sections: { key: MainMenuSection; label: string; menu: MenuId }[] = [];
	const visited = new Set<string>();
	const visit = (menu: MenuId, label: string, depth: number): void => {
		const id = mainMenuId(menu);
		if (!id || visited.has(id) || sections.length >= 128) return;
		visited.add(id);
		const children = defaultDesktopMenuItems(menu);
		if (!children.length) return;
		sections.push({ key: mainMenuSectionKey(menu), label, menu });
		if (depth >= 5) return;
		for (const item of children) if ('submenu' in item) {
			visit(item.submenu, `${label} › ${menuItemTitle(item)}`, depth + 1);
		}
	};
	for (const root of roots) {
		if ((root.menu === vcsMenu || root.menu === gitMenu) && !visibleTopLevel.has(mainMenuId(root.menu))) continue;
		visit(root.menu, root.label, 0);
	}
	return cachedMainMenuSections = sections;
};
const mainMenuCatalog = (): Map<string, DesktopMenuItem> => {
	if (cachedMainMenuCatalog) return cachedMainMenuCatalog;
	const catalog = new Map<string, DesktopMenuItem>();
	const titles = new Map<string, Set<string>>();
	for (const section of mainMenuSections()) {
		for (const item of defaultDesktopMenuItems(section.menu)) {
			const key = menuItemKey(item);
			catalog.set(key, item);
			if (!titles.has(key)) titles.set(key, new Set());
			titles.get(key)!.add(menuItemTitle(item));
		}
	}
	cachedMainMenuTitles = titles;
	return cachedMainMenuCatalog = catalog;
};
const mainMenuRows = (section: MainMenuSection, state: MainMenuState): string[] => {
	const target = mainMenuSections().find(item => item.key === section)!;
	const baseline = defaultDesktopMenuItems(target.menu).map(menuItemKey);
	const override = state[section];
	if (!override) return baseline;
	const catalog = mainMenuCatalog();
	const rows = override.order.filter(key => key.startsWith(menuSeparatorPrefix) || catalog.has(key));
	for (const key of baseline) if (!rows.includes(key) && !override.hidden.includes(key)) rows.push(key);
	return rows;
};
const customizedMainMenuItems = (menu: Parameters<typeof nativeMenuItems>[0], items: DesktopMenuItem[]): DesktopMenuItem[] => {
	const key = mainMenuSectionKey(menu);
	const override = appliedMainMenuState[key];
	if (!override) return items;
	const target = mainMenuSections().find(item => item.key === key);
	if (!target) return items;
	const catalog = mainMenuCatalog();
	let group = 0;
	return mainMenuRows(target.key, appliedMainMenuState).flatMap((key, order) => {
		if (key.startsWith(menuSeparatorPrefix)) { group++; return []; }
		const item = catalog.get(key);
		if (!item) return [];
		const icon = override.icons?.[key];
		const savedTitle = override.titles?.[key];
		const title = savedTitle && cachedMainMenuTitles?.get(key)?.has(savedTitle) ? savedTitle : undefined;
		const customized = 'command' in item && (icon || title)
			? { ...item, command: { ...item.command, ...(icon ? { icon: { id: icon } } : {}),
				...(title ? { title } : {}) } } : item;
		return [{ ...customized, group: `rocketbrain_custom_${String(group).padStart(3, '0')}`, order }];
	});
};
MenuRegistry.getMenuItems = menu => customizedMainMenuItems(menu, defaultDesktopMenuItems(menu));
const notifyMainMenuChanged = (keys: readonly MainMenuSection[]): void => {
	// MenuService rebuilds a menu after its registry emits a change. Both
	// registration and disposal fire before a user can open the refreshed menu.
	for (const section of mainMenuSections().filter(item => keys.includes(item.key))) {
		MenuRegistry.appendMenuItem(section.menu, { group: 'rocketbrain_refresh',
			command: { id: 'rocketbrain.desktop.settingsDialog', title: 'Settings…' } }).dispose();
	}
};

// File quick search remains available, including ordinary editor navigation providers.
// Resolve the typed prefix itself so a prefix entered into the file picker cannot
// restore disabled native command, view, marketplace or MCP access.
const desktopExcludedQuickAccess = new Set(['>', 'ext ', 'ext install ', 'mcpr ', '?']);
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

async function openDatabaseFiles(views: IViewsService): Promise<void> {
	const opened = await views.openView(databaseFilesView, true);
	if (!opened) {
		// The extension may still be activating; keep its dedicated container reachable.
		await views.openViewContainer(filesContainer, true);
	}
}

CommandsRegistry.registerCommand('rocketbrain.desktop.focusFilesTool', async accessor => {
	const views = accessor.get(IViewsService);
	if (accessor.get(IContextKeyService).getContextKeyValue(modeKey) === 'datagrip') {
		const descriptors = accessor.get(IViewDescriptorService);
		const files = descriptors.getViewContainerById(filesContainer);
		if (files && descriptors.getViewContainerLocation(files) !== ViewContainerLocation.AuxiliaryBar) {
			descriptors.moveViewContainerToLocation(files, ViewContainerLocation.AuxiliaryBar,
				undefined, 'rocketbrain-workbench');
		}
		await openDatabaseFiles(views);
	} else {
		await views.openViewContainer(filesContainer, true);
	}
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
	{ id: MenuId.MenubarFileMenu, item: { group: '1_new', order: 0,
		submenu: fileNewMenu, title: 'New' } },
	{ id: fileNewMenu, item: { group: 'project', order: 0,
		command: { id: 'rocketbrain.desktop.newProjectDialog', title: 'Project…' } } },
	{ id: fileNewMenu, item: { group: 'project', order: 1,
		command: { id: 'rocketbrain.desktop.cloneRepositoryDialog', title: 'Project from Version Control…' } } },
	{ id: MenuId.MenubarFileMenu, item: { group: '1_new', order: 1,
		command: { id: 'rocketbrain.desktop.newProjectDialog', title: 'New Project…' } } },
	{ id: fileNewMenu, item: { group: 'file', order: 0,
		command: { id: 'workbench.action.files.newUntitledFile', title: 'New Text File' } } },
	{ id: fileNewMenu, item: { group: 'database', order: 0,
		command: { id: 'rocketbrain.desktop.newDataSourceDialog', title: 'Data Source…' } } },
	{ id: MenuId.MenubarFileMenu, item: { group: '4_database', order: 0,
		command: { id: 'rocketbrain.desktop.dataSourcesDialog', title: 'Data Sources…' } } },
	{ id: MenuId.MenubarFileMenu, item: { group: '5_cache', order: 0,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'intellij'),
		submenu: cacheRecoveryMenu, title: 'Cache Recovery' } },
	{ id: cacheRecoveryMenu, item: { group: 'repair', order: 0,
		command: { id: 'rocketbrain.recovery.repairIde', title: 'Repair IDE…' } } },
	{ id: MenuId.MenubarFileMenu, item: { group: '5_cache', order: 1,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'intellij'),
		command: { id: 'rocketbrain.recovery.invalidateCaches', title: 'Invalidate Caches…' } } },
	{ id: MenuId.MenubarFileMenu, item: { group: '5_cache', order: 1,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'datagrip'),
		command: { id: 'rocketbrain.desktop.invalidateCachesDialog', title: 'Invalidate Caches…' } } },
	{ id: MenuId.MenubarFileMenu, item: { group: '6_settings', order: 0,
		command: { id: 'rocketbrain.desktop.settingsDialog', title: 'Settings…' } } },
	{ id: MenuId.MenubarFileMenu, item: { group: '6_settings', order: 0.5,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'intellij'),
		submenu: fileNewProjectsSetupMenu, title: 'New Projects Setup' } },
	{ id: fileNewProjectsSetupMenu, item: { group: 'settings', order: 0,
		command: { id: 'rocketbrain.desktop.settingsForNewProjects', title: 'Settings for New Projects…' } } },
	{ id: MenuId.MenubarFileMenu, item: { group: '6_settings', order: 1,
		submenu: fileManageIdeSettingsMenu, title: 'Manage IDE Settings' } },
	{ id: fileManageIdeSettingsMenu, item: { group: 'import', order: 0,
		command: { id: 'rocketbrain.desktop.importSettingsDialog', title: 'Import Settings…' } } },
	{ id: gitMenu, item: { group: 'repository', order: 0,
		command: { id: 'rocketbrain.desktop.cloneRepositoryDialog', title: 'Clone…' } } },
	{ id: gitMenu, item: { group: 'conflicts', order: 0,
		command: { id: 'rocketbrain.desktop.resolveGitConflicts', title: 'Resolve Conflicts…' } } },
	{ id: gitMenu, item: { group: 'navigation', order: 0,
		command: { id: 'rocketbrain.vcs.log.show', title: 'Show Git Log' } } },
	{ id: gitMenu, item: { group: 'navigation', order: 0.5,
		command: { id: 'rocketbrain.vcs.tag.new', title: 'New Tag…' } } },
	{ id: gitMenu, item: { group: 'navigation', order: 1,
		command: { id: 'rocketbrain.vcs.commit.show', title: 'Commit…' } } },
	{ id: MenuId.SCMTitle, item: { group: 'navigation', order: 99,
		command: { id: 'rocketbrain.desktop.resolveGitConflicts', title: 'Resolve Conflicts…', icon: { id: 'warning' } } } },
	{ id: vcsMenu, item: { group: 'repository', order: 0,
		command: { id: 'rocketbrain.desktop.cloneRepositoryDialog', title: 'Get from Version Control…' } } },
	{ id: vcsMenu, item: { group: 'repository', order: 1,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'intellij'),
		command: { id: 'rocketbrain.desktop.enableVersionControlIntegration', title: 'Enable Version Control Integration…' } } },
	{ id: gitMenu, item: { group: 'repository', order: 1,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'intellij'),
		command: { id: 'rocketbrain.desktop.enableVersionControlIntegration', title: 'Enable Version Control Integration…' } } },
	{ id: gitMenu, item: { group: 'repository', order: 2,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'datagrip'),
		command: { id: 'rocketbrain.desktop.enableVersionControlIntegration', title: 'Enable Version Control Integration…' } } },
	{ id: MenuId.MenubarFileMenu, item: { group: '5_autosave', order: 5, command: { id: 'rocketbrain.java.setup', title: 'Java Setup…' } } },
	{ id: MenuId.MenubarHelpMenu, item: { group: '6_updates', order: 1, command: { id: 'rocketbrain.desktop.checkForUpdates', title: 'Check for Rocketbrain Updates…' } } },
	{ id: MenuId.MenubarEditMenu, item: { group: '2_find', order: 0, submenu: findMenu, title: 'Find' } },
	{ id: MenuId.MenubarGoMenu, item: { group: '0_search', order: 0,
		command: { id: 'rocketbrain.searchEverywhere', title: 'Search Everywhere…' } } },
	{ id: findMenu, item: { group: 'navigation', order: 0, command: { id: 'actions.find', title: 'Find…' } } },
	{ id: findMenu, item: { group: 'navigation', order: 1, command: { id: 'editor.action.startFindReplaceAction', title: 'Replace…' } } },
	{ id: findMenu, item: { group: 'navigation', order: 2,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'intellij'),
		command: { id: 'rocketbrain.desktop.findInFilesDialog', title: 'Find in Files…' } } },
	{ id: findMenu, item: { group: 'navigation', order: 3,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'intellij'),
		command: { id: 'rocketbrain.desktop.replaceInFilesDialog', title: 'Replace in Files…' } } },
	{ id: findMenu, item: { group: 'navigation', order: 2,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'datagrip'),
		command: { id: 'workbench.action.findInFiles', title: 'Find in Files…' } } },
	{ id: findMenu, item: { group: 'navigation', order: 3,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'datagrip'),
		command: { id: 'workbench.action.replaceInFiles', title: 'Replace in Files…' } } },
	{ id: MenuId.MenubarEditMenu, item: { group: '3_bookmarks', order: 0, submenu: bookmarksMenu, title: 'Bookmarks' } },
	{ id: bookmarksMenu, item: { group: 'navigation', order: 0, command: { id: 'rocketbrain.bookmarks.toggle', title: 'Add or Remove Line Bookmark' } } },
	{ id: bookmarksMenu, item: { group: 'navigation', order: 1, command: { id: 'rocketbrain.bookmarks.assign', title: 'Assign Mnemonic' } } },
	{ id: bookmarksMenu, item: { group: 'navigation', order: 2, command: { id: 'rocketbrain.bookmarks.show', title: 'Show Bookmarks' } } },
	{ id: MenuId.MenubarViewMenu, item: { group: '2_tool_windows', order: 0, submenu: toolWindowsMenu, title: 'Tool Windows' } },
	{ id: MenuId.MenubarViewMenu, item: { group: '3_bytecode', order: 0,
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'intellij'),
		command: { id: 'rocketbrain.java.showBytecode', title: 'Show Bytecode' } } },
	{ id: MenuId.MenubarViewMenu, item: { group: '6_quick_switch', order: 0, submenu: quickSwitchSchemeMenu, title: 'Quick Switch Scheme' } },
	{ id: quickSwitchSchemeMenu, item: { group: 'navigation', order: 0, command: { id: 'rocketbrain.desktop.quickSwitchLayout', title: 'Layout' } } },
	{ id: MenuId.MenubarAppearanceMenu, item: { group: '1_appearance', order: 0, command: { id: 'rocketbrain.desktop.toggleToolWindowBars', title: 'Tool Window Bars' } } },
	{ id: MenuId.MenubarAppearanceMenu, item: { group: '1_appearance', order: 1, command: { id: 'rocketbrain.desktop.toggleSingleToolWindowBar', title: 'Use Single Tool Window Bar' } } },
	{ id: MenuId.MenubarAppearanceMenu, item: { group: '1_appearance', order: 2, command: { id: 'rocketbrain.desktop.toggleToolbar', title: 'Toolbar' } } },
	{ id: MenuId.MenubarAppearanceMenu, item: { group: '1_appearance', order: 3, command: { id: 'rocketbrain.desktop.toggleStatusBar', title: 'Status Bar' } } },
	{ id: MenuId.MenubarAppearanceMenu, item: { group: '1_appearance', order: 3.5,
		submenu: statusBarWidgetsMenu, title: 'Status Bar Widgets' } },
	{ id: MenuId.MenubarAppearanceMenu, item: { group: '1_appearance', order: 4, submenu: mainMenuPlacementMenu, title: 'Main Menu' } },
	{ id: mainMenuPlacementMenu, item: { group: 'placement', order: 0,
		command: { id: 'rocketbrain.desktop.hideMainMenuUnderHamburger', title: 'Hide under Hamburger Button',
			toggled: ContextKeyExpr.equals('rocketbrain.mainMenuPlacement', 'hamburger') } } },
	{ id: mainMenuPlacementMenu, item: { group: 'placement', order: 1,
		command: { id: 'rocketbrain.desktop.mergeMainMenu', title: 'Merge with Main Toolbar',
			toggled: ContextKeyExpr.equals('rocketbrain.mainMenuPlacement', 'merge') } } },
	{ id: mainMenuPlacementMenu, item: { group: 'placement', order: 2,
		command: { id: 'rocketbrain.desktop.showMainMenuAbove', title: 'Show above Main Toolbar',
			toggled: ContextKeyExpr.equals('rocketbrain.mainMenuPlacement', 'above') } } },
	{ id: MenuId.MenubarAppearanceMenu, item: { group: '1_appearance', order: 5,
		submenu: navigationBarPlacementMenu, title: 'Navigation Bar',
		when: ContextKeyExpr.equals('rocketbrain.workspaceMode', 'intellij') } },
	{ id: navigationBarPlacementMenu, item: { group: 'placement', order: 0, command: {
		id: 'rocketbrain.desktop.navigationBar.top', title: 'Top',
		toggled: ContextKeyExpr.equals('rocketbrain.navigationBarPlacement', 'top') } } },
	{ id: navigationBarPlacementMenu, item: { group: 'placement', order: 1, command: {
		id: 'rocketbrain.desktop.navigationBar.status', title: 'In Status Bar',
		toggled: ContextKeyExpr.equals('rocketbrain.navigationBarPlacement', 'status') } } },
	{ id: navigationBarPlacementMenu, item: { group: 'placement', order: 2, command: {
		id: 'rocketbrain.desktop.navigationBar.hidden', title: "Don't show",
		toggled: ContextKeyExpr.equals('rocketbrain.navigationBarPlacement', 'hidden') } } },
	{ id: navigationBarPlacementMenu, item: { group: 'options', order: 0, command: {
		id: 'rocketbrain.desktop.navigationBar.toggleShowMembers', title: 'Show Members',
		toggled: ContextKeyExpr.equals('rocketbrain.navigationBarShowMembers', true) } } },
	{ id: MenuId.MenubarAppearanceMenu, item: { group: '3_settings', order: 0,
		command: { id: 'rocketbrain.desktop.appearanceSettings', title: 'Appearance Settings…' } } },
	{ id: quickSwitchSchemeMenu, item: { group: 'navigation', order: 1, command: { id: 'rocketbrain.desktop.quickSwitchViewMode', title: 'View Mode' } } },
	{ id: MenuId.CommandPalette, item: { command: { id: 'rocketbrain.desktop.toggleSingleToolWindowBar', title: 'Use Single Tool Window Bar' } } },
	{ id: MenuId.MenubarMainMenu, item: { order: 7.5, submenu: windowMenu,
		title: { value: 'Window', original: 'Window', mnemonicTitle: '&&Window' } } },
	{ id: windowMenu, item: { group: '1_tool_windows', order: 0, submenu: activeToolWindowMenu, title: 'Active Tool Window' } },
	{ id: windowMenu, item: { group: '2_editor_tabs', order: 0, submenu: editorTabsMenu, title: 'Editor Tabs' } },
	{ id: windowMenu, item: { group: '3_layouts', order: 0, submenu: layoutsMenu, title: 'Layouts' } },
	{ id: editorTabsMenu, item: { group: 'settings', order: 0,
		command: { id: 'rocketbrain.desktop.configureEditorTabs', title: 'Configure Editor Tabs…' } } },
	{ id: MenuId.EditorTitleContext, item: { group: '9_configuration', order: 0,
		command: { id: 'rocketbrain.desktop.configureEditorTabs', title: 'Configure Editor Tabs…' } } },
	{ id: activeToolWindowMenu, item: { group: 'navigation', order: 0, command: { id: 'rocketbrain.desktop.hideActiveToolWindow', title: 'Hide Active Tool Window' } } },
	{ id: activeToolWindowMenu, item: { group: 'navigation', order: 1, command: { id: 'rocketbrain.desktop.toggleToolWindows', title: 'Hide All Windows / Restore Windows' } } },
	{ id: activeToolWindowMenu, item: { group: 'navigation', order: 2, command: { id: 'rocketbrain.desktop.focusLastTool', title: 'Jump to Last Tool Window' } } },
	{ id: activeToolWindowMenu, item: { group: 'navigation', order: 3, command: { id: 'rocketbrain.desktop.activeToolViewMode', title: 'View Mode...' } } },
	{ id: layoutsMenu, item: { group: 'save', order: 0, command: { id: 'rocketbrain.desktop.saveNewLayout', title: 'Save Current Layout as New' } } },
]);

class RocketbrainWorkbench {
	private readonly disposables = new DisposableStore();
	private quickLists: RocketbrainQuickList[] = [];
	private readonly quickListCommands = new Map<string, { dispose(): void }>();
	private readonly root: HTMLElement;
	private readonly titleBar: HTMLElement | undefined;
	private readonly commonActions: WorkbenchAction[];
	private readonly javaActions: WorkbenchAction[];
	private readonly javaOverflowActions: WorkbenchAction[];
	private readonly databaseActions: WorkbenchAction[];
	private readonly databaseOverflowActions: WorkbenchAction[];
	private readonly utilityNavigation: HTMLElement;
	private readonly toolbarButtons = new Map<ToolbarSection, Map<string, HTMLButtonElement>>();
	private readonly toolbarMoreButtons = new Map<ToolbarSection, HTMLButtonElement>();
	private toolbarState: ToolbarState = defaultToolbarState();
	private mainMenuState: MainMenuState = {};
	private readonly javaMode: HTMLButtonElement;
	private readonly databaseMode: HTMLButtonElement;
	private readonly projectWidget: HTMLButtonElement;
	private readonly branchWidget: HTMLButtonElement;
	private readonly runConfigurationWidget: HTMLButtonElement;
	private readonly runConfigurationGroup: HTMLElement;
	private readonly javaTools: HTMLElement;
	private readonly javaRightTools: HTMLElement;
	private readonly javaBottomTools: HTMLElement;
	private readonly databaseTools: HTMLElement;
	private readonly databaseBottomTools: HTMLElement;
	private readonly databaseTopTools: HTMLElement;
	private readonly databasePinnedTools: HTMLElement;
	private readonly databaseTopActions: WorkbenchAction[];
	private readonly pinnedDatabaseTools = new Set<string>();
	private readonly javaToolActions: WorkbenchAction[];
	private readonly databaseToolActions: WorkbenchAction[];
	private readonly javaSupplementaryActions: WorkbenchAction[];
	private readonly databaseSupplementaryActions: WorkbenchAction[];
	private readonly toolActions: WorkbenchAction[];
	private readonly notificationFeedIds = new WeakMap<object, number>();
	private nextNotificationFeedId = 0;
	private readonly toolWindowTargets = new Map<string, { label: string; kind: 'view' | 'container' }>();
	private readonly toolWindowHeaderButtons = new Map<ToolWindowPart, HTMLButtonElement>();
	private mainMenuPlacement: MainMenuPlacement = 'merge';
	private readonly mainMenuPlacementContext: IContextKey<MainMenuPlacement>;
	private navigationBarPlacement: NavigationBarPlacement = 'status';
	private readonly navigationBarPlacementContext: IContextKey<NavigationBarPlacement>;
	private navigationBarShowMembers = true;
	private readonly navigationBarShowMembersContext: IContextKey<boolean>;
	private readonly navigationBar: HTMLElement;
	private navigationBarEditorListener: { dispose(): void } | undefined;
	private navigationBarModelListener: { dispose(): void } | undefined;
	private navigationBarUpdateSequence = 0;
	private readonly projectGroupTabsContext: IContextKey<boolean>;
	private projectGroupTabs = true;
	private projectRemovedFromSidebar = false;
	private projectViewId: ProjectViewId = 'project';
	private projectScopes: { id: string; label: string }[] = [];
	private closeProjectViewList: (() => void) | undefined;
	private projectToolWindowViewMode: ProjectToolWindowViewMode = 'dock-pinned';
	private projectUnpinnedFocusCheck: number | undefined;
	private projectDetachedHost: ProjectDetachedHost | undefined;
	private projectDetachedOpen = false;
	private projectDetachedBounds: { x: number; y: number; width: number; height: number } | undefined;
	private projectDetachedTransition: Promise<void> = Promise.resolve();
	private projectDetachedOpening: Promise<void> | undefined;
	private projectSpacePreview: ProjectSpacePreview | undefined;
	private javaUsagesPopup: JavaUsagesPopup | undefined;
	private databaseToolWindowViewMode: ProjectToolWindowViewMode = 'dock-pinned';
	private databaseDetachedHost: ProjectDetachedHost | undefined;
	private databaseDetachedOpen = false;
	private databaseDetachedBounds: { x: number; y: number; width: number; height: number } | undefined;
	private databaseDetachedTransition: Promise<void> = Promise.resolve();
	private databaseDetachedOpening: Promise<void> | undefined;
	private runToolWindowViewMode: ProjectToolWindowViewMode = 'dock-pinned';
	private runDetachedHost: RunDetachedHost | undefined;
	private runDetachedOpen = false;
	private runDetachedBounds: { x: number; y: number; width: number; height: number } | undefined;
	private runDetachedTransition: Promise<void> = Promise.resolve();
	private runDetachedOpening: Promise<void> | undefined;
	private resultsWindowHost: ResultsWindowHost | undefined;
	private additionalUnpinnedFocusCheck: number | undefined;
	private readonly toolWindowMenuItems: { dispose(): void }[] = [];
	private readonly jetBrainsMenuItems: { dispose(): void }[] = [];
	private projectImportMenuItem: { dispose(): void } | undefined;
	private projectFromExistingSourcesMenuItem: { dispose(): void } | undefined;
	private projectStructureMenuItem: { dispose(): void } | undefined;
	private projectOpenMenuItem: { dispose(): void } | undefined;
	private findUsagesMenuItem: { dispose(): void } | undefined;
	private runConfigurationMenuItem: { dispose(): void } | undefined;
	private databaseScriptMenuItem: { dispose(): void } | undefined;
	private versionControlMenuItem: { dispose(): void } | undefined;
	private versionControlMenuKind: 'git' | 'vcs' | undefined;
	private homeSidebar: HTMLElement | undefined;
	private homeEditor: HTMLElement | undefined;
	private databaseHomeEditor: HTMLElement | undefined;
	private databaseQuickStart: HTMLElement | undefined;
	private homeRecentList: HTMLElement | undefined;
	private homeSearch: HTMLInputElement | undefined;
	private homeRecents: { label: string; path: string; uri: URI; remoteAuthority?: string; workspaceFile: boolean }[] = [];
	private homeRefresh = 0;
	private homeSidebarRestoreWidth: number | undefined;
	private homeSidebarAdjustedWidth: number | undefined;
	private firstRunComplete = false;
	private readonly sessionFirstRunComplete = new Set<WorkspaceMode>();
	private firstRunMode: WorkspaceMode | undefined;
	private firstRunManual = false;
	private manualFirstRunFocus: HTMLElement | undefined;
	private firstRunOverlay: HTMLElement | undefined;
	private firstRunPanel: HTMLElement | undefined;
	private firstRunView: 'choices' | 'jetbrains' | 'jetbrains-preview' | 'jetbrains-applied' | 'vscode' | 'vscode-preview' | 'vscode-applied' | 'other' | 'manual-zip' | 'manual-components' | 'manual-applied' = 'choices';
	private manualZipPreview: { token: string; source: string; components: { id: string; label: string; supported: boolean; note: string }[]; entries: { key: string; label: string; value: unknown; changed: boolean }[] } | undefined;
	private manualZipSelected = new Set<string>();
	private manualZipMessage = '';
	private manualZipSequence = 0;
	private manualZipApplied: { source: string; count: number; components: string[] } | undefined;
	private firstRunJetBrainsPreview: { token: string; source: string;
		entries: { key: string; label: string; value: unknown; previous?: unknown; changed: boolean }[];
		excluded: string } | undefined;
	private firstRunJetBrainsSelected = new Set<string>();
	private firstRunJetBrainsMessage = '';
	private firstRunJetBrainsSources: { id: string; label: string; older: boolean }[] = [];
	private firstRunJetBrainsShowOlder = false;
	private firstRunJetBrainsPreviewSequence = 0;
	private firstRunJetBrainsApplied: { source: string; count: number } | undefined;
	private firstRunVSCodeSources: { id: string; label: string }[] = [];
	private firstRunVSCodePreview: { token: string; source: string;
		entries: { key: string; value: unknown; previous?: unknown; changed: boolean }[];
		excluded: string } | undefined;
	private firstRunVSCodeSelected = new Set<string>();
	private firstRunVSCodePreviewSequence = 0;
	private firstRunVSCodeMessage = '';
	private firstRunVSCodeApplied: { source: string; count: number } | undefined;
	private firstRunButtons: HTMLButtonElement[] = [];
	private firstRunUnderlying: { element: HTMLElement; inert: boolean }[] = [];
	private readonly javaNavigation: HTMLElement;
	private readonly databaseNavigation: HTMLElement;
	private readonly lastTools = new Map<WorkspaceMode, string>();
	private readonly layoutStorage: Storage | undefined;
	private fileColorGeneration = 0;
	private fileColoredTab: { element: HTMLElement; before: string; applied: string } | undefined;
	private readonly layoutPreferences = new Map<WorkspaceMode, LayoutPreference>();
	private readonly modeLayouts = new Map<WorkspaceMode, ModeLayoutSnapshot>();
	private initialDatabasePanelHeightPending = false;
	private readonly namedLayouts: NamedLayout[] = [];
	private readonly activeNamedLayouts = new Map<WorkspaceMode, string>();
	private readonly namedLayoutMenuItems: { dispose(): void }[] = [];
	private readonly viewingModeMenuItems: { dispose(): void }[] = [];
	private readonly statusBarWidgetCommands = new Map<string, {
		id: string; contextKey: string; visible: IContextKey<boolean>; registration: { dispose(): void };
	}>();
	private statusBarWidgetCommandSequence = 0;
	private readonly sideToolWindowBarsHidden = new Map<WorkspaceMode, boolean>();
	private readonly sideToolWindowBarsExplicit = new Map<WorkspaceMode, boolean>();
	private toolbarHidden = false;
	private statusBarHidden: boolean | undefined;
	private compactMode = false;
	private keepPopupsOpenForToggleItems = false;
	private hideToolWindowsOnEditorTabDoubleClick = false;
	private activeViewMode: 'distraction' | 'presentation' | undefined;
	private focusViewSnapshot: FocusViewSnapshot | undefined;
	private zenModeActive = false;
	private readonly defaultSideBarWidths = new Map<WorkspaceMode, number>();
	private toolWindowBarsHidden = false;
	private singleToolWindowBar = true;
	private showDatabaseToolWindowNames = false;
	private databaseExplorerToolbarVisible = true;
	private appliedMode: WorkspaceMode | undefined;
	private restoreStructure = false;
	private hiddenToolWindows: { parts: ToolWindowPart[]; maximizedAuxiliaryBar: boolean } | undefined;
	private pending = Promise.resolve();
	private disposed = false;
	private closeDialog: (() => void) | undefined;
	private closeToolWindowMenu: (() => void) | undefined;
	private closeToolbarMenu: (() => void) | undefined;
	private closeMainGearMenu: (() => void) | undefined;
	private closeJavaGutterMenu: (() => void) | undefined;
	private javaGutterEditorListener: { dispose(): void } | undefined;
	private javaGutterModelListener: { dispose(): void } | undefined;
	private javaGutterEditor: ICodeEditor | undefined;
	private javaGutterDecorations: IEditorDecorationsCollection | undefined;
	private intentionContainer: HTMLElement | undefined;
	private closeToolWindowDrag: (() => void) | undefined;
	private draggingToolWindow: string | undefined;
	private selectedRunConfiguration: { id: string; name: string; type?: string } | null = null;
	private headerRefresh = 0;
	private readonly inlineResultSlots = new Map<number | 'legacy', {
		webview: IOverlayWebview; targetWindow: CodeWindow; token: string;
		messageListener: { dispose(): void }; zone?: { editor: ICodeEditor; id: string; uri: string; domNode: HTMLElement;
			modelChanged: { dispose(): void }; contentChanged: { dispose(): void } };
	}>();
	private activeInlineResult: number | 'legacy' = 'legacy';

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
		@IWorkspacesService private readonly workspaces: IWorkspacesService,
		@IWorkspaceTrustManagementService private readonly workspaceTrust: IWorkspaceTrustManagementService,
		@IAuxiliaryWindowService private readonly auxiliaryWindows: IAuxiliaryWindowService,
		@IConfigurationService private readonly configuration: IConfigurationService,
		@IActionWidgetService private readonly actionWidgets: IActionWidgetService,
		@IWebviewService private readonly webviews: IWebviewService,
		@ISearchService private readonly searchService: ISearchService,
		@IHostService private readonly hostService: IHostService,
		@IStatusbarService private readonly statusbar: IStatusbarService,
	) {
		this.root = layout.mainContainer;
		const collectWidgets = () => this.statusBarWidgetMenuItems();
		collectStatusBarWidgetMenuItems = collectWidgets;
		this.disposables.add({ dispose: () => {
			if (collectStatusBarWidgetMenuItems === collectWidgets) collectStatusBarWidgetMenuItems = undefined;
			for (const widget of this.statusBarWidgetCommands.values()) widget.registration.dispose();
			this.statusBarWidgetCommands.clear();
		} });
		this.disposables.add(this.statusbar.onDidChangeEntryVisibility(({ id, visible }) => {
			this.statusBarWidgetCommands.get(id)?.visible.set(visible);
		}));
		this.quickLists = readQuickLists(this.configuration.getValue?.(quickListsSetting));
		this.syncQuickListCommands();
		this.disposables.add({ dispose: () => {
			for (const entry of this.quickListCommands.values()) entry.dispose();
			this.quickListCommands.clear();
		} });
		this.zenModeActive = this.context.getContextKeyValue('inZenMode') === true;
		const window = this.root.ownerDocument.defaultView!;
		let layoutStorage: Storage | undefined;
		try {
			layoutStorage = window.localStorage;
			this.projectGroupTabs = layoutStorage.getItem(projectGroupTabsStorageKey) !== 'false';
			this.projectRemovedFromSidebar = layoutStorage.getItem(projectRemovedFromSidebarStorageKey) === 'true';
			const savedProjectViewMode = layoutStorage.getItem(projectToolWindowViewModeStorageKey);
			if (projectToolWindowViewModes.some(option => option.id === savedProjectViewMode)) {
				this.projectToolWindowViewMode = savedProjectViewMode as ProjectToolWindowViewMode;
			}
			this.projectDetachedOpen = layoutStorage.getItem(projectDetachedOpenStorageKey) === 'true';
			const savedDatabaseViewMode = layoutStorage.getItem(databaseToolWindowViewModeStorageKey);
			if (projectToolWindowViewModes.some(option => option.id === savedDatabaseViewMode)) {
				this.databaseToolWindowViewMode = savedDatabaseViewMode as ProjectToolWindowViewMode;
			}
			this.databaseDetachedOpen = layoutStorage.getItem(databaseDetachedOpenStorageKey) === 'true';
			const savedRunViewMode = layoutStorage.getItem(runToolWindowViewModeStorageKey);
			if (projectToolWindowViewModes.some(option => option.id === savedRunViewMode)) {
				this.runToolWindowViewMode = savedRunViewMode as ProjectToolWindowViewMode;
			}
			this.runDetachedOpen = layoutStorage.getItem(runDetachedOpenStorageKey) === 'true';
			try {
				const bounds = JSON.parse(layoutStorage.getItem(projectDetachedBoundsStorageKey) || 'null');
				if (Number.isFinite(bounds?.x) && Number.isFinite(bounds?.y) &&
					Number.isFinite(bounds?.width) && Number.isFinite(bounds?.height) &&
					bounds.width >= 200 && bounds.height >= 200 && bounds.width <= 10000 && bounds.height <= 10000) {
					this.projectDetachedBounds = bounds;
				}
			} catch { /* Use the default detached window bounds. */ }
			try {
				const bounds = JSON.parse(layoutStorage.getItem(databaseDetachedBoundsStorageKey) || 'null');
				if (Number.isFinite(bounds?.x) && Number.isFinite(bounds?.y) &&
					Number.isFinite(bounds?.width) && Number.isFinite(bounds?.height) &&
					bounds.width >= 200 && bounds.height >= 200 && bounds.width <= 10000 && bounds.height <= 10000) {
					this.databaseDetachedBounds = bounds;
				}
			} catch { /* Use the default Database Explorer window bounds. */ }
			try {
				const bounds = JSON.parse(layoutStorage.getItem(runDetachedBoundsStorageKey) || 'null');
				if (Number.isFinite(bounds?.x) && Number.isFinite(bounds?.y) &&
					Number.isFinite(bounds?.width) && Number.isFinite(bounds?.height) &&
					bounds.width >= 200 && bounds.height >= 200 && bounds.width <= 10000 && bounds.height <= 10000) {
					this.runDetachedBounds = bounds;
				}
			} catch { /* Use the default Run window bounds. */ }
			this.initialDatabasePanelHeightPending = layoutStorage.getItem('rocketbrain.workbench.layout.database') === null;
			this.firstRunComplete = firstRunCompleted(layoutStorage, this.currentMode());
			this.toolbarHidden = layoutStorage.getItem('rocketbrain.workbench.toolbarHidden') === 'true';
			const savedMenuPlacement = layoutStorage.getItem(mainMenuPlacementStorageKey);
			if (savedMenuPlacement === 'hamburger' || savedMenuPlacement === 'merge' || savedMenuPlacement === 'above') {
				this.mainMenuPlacement = savedMenuPlacement;
			}
			const savedNavigationBarPlacement = layoutStorage.getItem(navigationBarPlacementStorageKey);
			if (savedNavigationBarPlacement === 'top' || savedNavigationBarPlacement === 'status' || savedNavigationBarPlacement === 'hidden') {
				this.navigationBarPlacement = savedNavigationBarPlacement;
			}
			this.navigationBarShowMembers = layoutStorage.getItem(navigationBarShowMembersStorageKey) !== 'false';
			this.compactMode = layoutStorage.getItem('rocketbrain.workbench.compactMode') === 'true';
			this.keepPopupsOpenForToggleItems = layoutStorage.getItem(keepPopupsOpenForToggleItemsStorageKey) === 'true';
			this.hideToolWindowsOnEditorTabDoubleClick =
				layoutStorage.getItem(hideToolWindowsOnEditorTabDoubleClickStorageKey) === 'true';
			const savedStatusBar = layoutStorage.getItem('rocketbrain.workbench.statusBarHidden');
			if (savedStatusBar === 'true' || savedStatusBar === 'false') this.statusBarHidden = savedStatusBar === 'true';
			this.singleToolWindowBar = layoutStorage.getItem('rocketbrain.workbench.singleToolWindowBar') !== 'false';
			this.showDatabaseToolWindowNames =
				layoutStorage.getItem('rocketbrain.workbench.databaseToolWindowNames') === 'true';
			this.databaseExplorerToolbarVisible =
				layoutStorage.getItem('rocketbrain.workbench.databaseExplorerToolbarVisible') !== 'false';
			for (const mode of ['java', 'database'] as const) {
				const saved = layoutStorage.getItem(`rocketbrain.workbench.toolWindowBarsHidden.${mode}`);
				this.sideToolWindowBarsHidden.set(mode, saved === 'true' || (saved === null &&
					(mode === 'database' || layoutStorage.getItem('rocketbrain.workbench.toolWindowBarsHidden') === 'true')));
				const explicit = layoutStorage.getItem(`rocketbrain.workbench.toolWindowBarsExplicit.${mode}`);
				this.sideToolWindowBarsExplicit.set(mode, explicit === 'true' || (explicit === null && saved !== null));
				const width = Number(layoutStorage.getItem(`rocketbrain.workbench.defaultSideBarWidth.${mode}`));
				if (Number.isFinite(width) && width >= 100 && width <= 10000) this.defaultSideBarWidths.set(mode, width);
			}
			this.toolWindowBarsHidden = this.effectiveSideToolWindowBarsHidden(this.currentMode());
			try {
				const pinned = JSON.parse(layoutStorage.getItem('rocketbrain.workbench.databasePinnedTools') || 'null');
				if (Array.isArray(pinned)) for (const id of pinned) {
					if ([databaseContainer, resultsContainer, filesContainer, 'rocketbrain.agentSessions.view'].includes(id)) {
						this.pinnedDatabaseTools.add(id);
					}
				}
			} catch { /* Use the default pinned tools. */ }
			for (const mode of ['java', 'database'] as const) {
				const saved = layoutStorage.getItem(`rocketbrain.workbench.layout.${mode}`);
				if (saved === 'default' || saved === 'custom') this.layoutPreferences.set(mode, saved);
				try {
					const snapshot = JSON.parse(layoutStorage.getItem(`rocketbrain.workbench.layoutState.${mode}`) || 'null');
					if (snapshot?.parts && snapshot?.locations && snapshot?.viewLocations && snapshot?.visible) {
						this.modeLayouts.set(mode, snapshot as ModeLayoutSnapshot);
					}
				} catch { /* Ignore an invalid saved layout. */ }
			}
			try {
				const saved = JSON.parse(layoutStorage.getItem('rocketbrain.workbench.namedLayouts.v1') || '[]');
				if (Array.isArray(saved)) {
					for (const entry of saved.slice(0, 60)) {
						if ((entry?.mode === 'java' || entry?.mode === 'database') &&
							typeof entry.id === 'string' && /^layout-[0-9]+$/.test(entry.id) &&
							typeof entry.name === 'string' && entry.name.length > 0 && entry.name.length <= 80 &&
							entry.snapshot?.parts && entry.snapshot?.locations && entry.snapshot?.viewLocations && entry.snapshot?.visible &&
							!this.namedLayouts.some(layout => layout.mode === entry.mode &&
								(layout.id === entry.id || layout.name.toLocaleLowerCase() === entry.name.toLocaleLowerCase()))) {
							this.namedLayouts.push(entry as NamedLayout);
						}
					}
				}
			} catch { /* Ignore an invalid saved layout list. */ }
			for (const mode of ['java', 'database'] as const) {
				const selected = layoutStorage.getItem(`rocketbrain.workbench.activeNamedLayout.${mode}`);
				if (selected && this.namedLayouts.some(layout => layout.mode === mode && layout.id === selected)) {
					this.activeNamedLayouts.set(mode, selected);
				}
			}
			if (layoutStorage.getItem('rocketbrain.workbench.layout.migrated') !== 'true') {
				const legacy = layoutStorage.getItem('rocketbrain.workbench.layout');
				if ((legacy === 'default' || legacy === 'custom') && !this.layoutPreferences.has(this.currentMode())) {
					this.layoutPreferences.set(this.currentMode(), legacy);
					layoutStorage.setItem(`rocketbrain.workbench.layout.${this.currentMode()}`, legacy);
				}
				layoutStorage.setItem('rocketbrain.workbench.layout.migrated', 'true');
			}
		} catch { /* The window can still use its restored layout when storage is unavailable. */ }
		this.layoutStorage = layoutStorage;
		this.mainMenuPlacementContext = this.context.createKey('rocketbrain.mainMenuPlacement', this.mainMenuPlacement);
		this.navigationBarPlacementContext = this.context.createKey('rocketbrain.navigationBarPlacement', this.navigationBarPlacement);
		this.navigationBarShowMembersContext = this.context.createKey('rocketbrain.navigationBarShowMembers', this.navigationBarShowMembers);
		this.projectGroupTabsContext = this.context.createKey('rocketbrain.project.groupTabs', this.projectGroupTabs);
		this.mainMenuState = this.loadMainMenuState();
		appliedMainMenuState = this.mainMenuState;
		if (Object.keys(this.mainMenuState).length) notifyMainMenuChanged(Object.keys(this.mainMenuState));
		this.titleBar = layout.getContainer(window, Parts.TITLEBAR_PART)?.querySelector<HTMLElement>('.titlebar-container') ?? undefined;
		const activityBar = layout.getContainer(window, Parts.ACTIVITYBAR_PART);

		const trusted = () => this.context.getContextKeyValue('isWorkspaceTrusted') === true;
		const project = () => trusted() && Number(this.context.getContextKeyValue('workspaceFolderCount')) > 0;
		const activeDebug = () => this.context.getContextKeyValue('inDebugMode') === true;
		const transaction = () => trusted() && this.context.getContextKeyValue('rocketbrain.sqlToolbarPendingTransaction') === true;

		this.javaActions = [
			{ label: 'Build', icon: 'tools', command: 'rocketbrain.java.workbench.build', enabled: project, compact: true },
			{ label: 'Run Java', icon: 'play', run: () => this.launchJava(false), enabled: project, primary: true },
			{ label: 'Debug Java', icon: 'debug-alt', run: () => this.launchJava(true), enabled: project },
			{ label: 'Stop', icon: 'debug-stop', command: 'rocketbrain.java.workbench.stop', enabled: activeDebug, compact: true },
			{ label: 'Test', icon: 'beaker', command: 'rocketbrain.java.testing.discover', enabled: project },
			{ label: 'Java Setup', icon: 'gear', command: 'rocketbrain.java.setup' },
		];
		this.javaOverflowActions = this.javaActions.filter(action =>
			action.label === 'Build' || action.label === 'Test' || action.label === 'Java Setup');

		this.databaseActions = [
			{ label: 'New Connection', icon: 'plug', run: () => this.openDataSourcesAndDrivers({ startAdd: true }), enabled: trusted },
			{ label: 'Open SQL Console', icon: 'terminal', command: 'rocketbrain.openConsole' },
			{ label: 'Run SQL', icon: 'play', command: 'rocketbrain.runQuery', enabled: () => trusted() && this.context.getContextKeyValue('rocketbrain.sqlToolbarRunnable') === true, primary: true },
			{ label: 'Run SQL Script…', icon: 'file-code', command: 'rocketbrain.sql.runPickedFile', enabled: trusted },
			{ label: 'Commit', icon: 'check', command: 'rocketbrain.commit', enabled: transaction, compact: true },
			{ label: 'Rollback', icon: 'discard', command: 'rocketbrain.rollback', enabled: transaction, compact: true },
		];
		this.databaseOverflowActions = this.databaseActions.filter(action => action.label !== 'Run SQL');

		this.commonActions = [
			{ label: 'Search Everywhere', icon: 'search', command: 'rocketbrain.searchEverywhere', compact: true },
			{ label: 'Settings', icon: 'settings-gear', run: () => this.currentMode() === 'java'
				? this.showMainGearMenu() : this.commands.executeCommand('rocketbrain.desktop.settingsDialog'), compact: true },
			{ label: 'Check for Updates', icon: 'cloud-download', command: 'rocketbrain.desktop.checkForUpdates', compact: true },
		];
		// These are public, zero-argument IDE commands with a usable toolbar entry point.
		// Keep this catalog explicit: the Code OSS command registry includes hidden,
		// argument-dependent, AI, and workbench-only commands that must not surface here.
		const javaEditor = () => project() && this.context.getContextKeyValue('editorLangId') === 'java';
		const sqlEditor = () => trusted() && this.context.getContextKeyValue('editorLangId') === 'sql';
		const connected = () => trusted() && this.context.getContextKeyValue('rocketbrain.mysqlConnected') === true;
		const stoppedJavaDebug = () => trusted() && this.context.getContextKeyValue('debugState') === 'stopped' &&
			this.context.getContextKeyValue('debugType') === 'rocketbrain-java';
		this.javaActions.push(
			{ label: 'New Project…', icon: 'folder', category: 'Project', command: 'rocketbrain.desktop.newProjectDialog' },
			{ label: 'Clone Project…', icon: 'repo-clone', category: 'Project', command: 'rocketbrain.desktop.cloneRepositoryDialog' },
			{ label: 'Rebuild Project', icon: 'refresh', category: 'Project', command: 'rocketbrain.java.workbench.rebuildProject', enabled: project },
			{ label: 'Go to Code Target', icon: 'go-to-file', category: 'Navigate', command: 'rocketbrain.java.navigateSymbol', enabled: javaEditor },
			{ label: 'Find Usages', icon: 'references', category: 'Navigate', command: 'rocketbrain.java.findUsages', enabled: javaEditor },
			{ label: 'Call Hierarchy', icon: 'list-tree', category: 'Navigate', command: 'rocketbrain.java.callHierarchy', enabled: javaEditor },
			{ label: 'Type Hierarchy', icon: 'symbol-class', category: 'Navigate', command: 'rocketbrain.java.typeHierarchy', enabled: javaEditor },
			{ label: 'File Structure', icon: 'symbol-method', category: 'Navigate', command: 'rocketbrain.java.fileStructure', enabled: javaEditor },
			{ label: 'Go to Test', icon: 'beaker', category: 'Test', command: 'rocketbrain.java.goToTest', enabled: javaEditor },
			{ label: 'Create Test', icon: 'new-file', category: 'Test', command: 'rocketbrain.java.createTest', enabled: javaEditor },
			{ label: 'Extract Method', icon: 'symbol-method', category: 'Refactor', command: 'rocketbrain.java.extractMethod', enabled: javaEditor },
			{ label: 'Extract Variable', icon: 'edit', category: 'Refactor', command: 'rocketbrain.java.extractVariable', enabled: javaEditor },
			{ label: 'Inline Method', icon: 'arrow-right', category: 'Refactor', command: 'rocketbrain.java.inlineMethod', enabled: javaEditor },
			{ label: 'Change Signature', icon: 'edit', category: 'Refactor', command: 'rocketbrain.java.changeSignature', enabled: javaEditor },
			{ label: 'Encapsulate Fields', icon: 'symbol-field', category: 'Refactor', command: 'rocketbrain.java.encapsulateFields', enabled: javaEditor },
			{ label: 'Move Class', icon: 'go-to-file', category: 'Refactor', command: 'rocketbrain.java.move', enabled: javaEditor },
			{ label: 'Safe Delete', icon: 'discard', category: 'Refactor', command: 'rocketbrain.java.safeDelete', enabled: javaEditor },
			{ label: 'Generate Members', icon: 'wand', category: 'Code', command: 'rocketbrain.java.generateMembers', enabled: javaEditor },
			{ label: 'Implement Methods', icon: 'symbol-method', category: 'Code', command: 'rocketbrain.java.implementMethods', enabled: javaEditor },
			{ label: 'Override Methods', icon: 'symbol-method', category: 'Code', command: 'rocketbrain.java.overrideMethods', enabled: javaEditor },
			{ label: 'Evaluate Expression', icon: 'debug-alt', category: 'Debug', command: 'rocketbrain.java.evaluateExpression', enabled: stoppedJavaDebug },
			{ label: 'Force Step Into', icon: 'debug-step-into', category: 'Debug', command: 'rocketbrain.java.forceStepInto', enabled: stoppedJavaDebug },
			{ label: 'Force Step Over', icon: 'debug-step-over', category: 'Debug', command: 'rocketbrain.java.forceStepOver', enabled: stoppedJavaDebug },
			{ label: 'Force Run to Cursor', icon: 'debug-continue', category: 'Debug', command: 'rocketbrain.java.forceRunToCursor', enabled: () => stoppedJavaDebug() && javaEditor() },
		);
		this.databaseActions.push(
			{ label: 'Data Sources…', icon: 'database', category: 'Project', command: 'rocketbrain.desktop.dataSourcesDialog', enabled: trusted },
			{ label: 'New Database Project…', icon: 'folder', category: 'Project', command: 'rocketbrain.db.project.new' },
			{ label: 'Open Database Project…', icon: 'folder', category: 'Project', command: 'rocketbrain.db.project.open' },
			{ label: 'New Query Console…', icon: 'terminal', category: 'Console', command: 'rocketbrain.db.files.newConsole', enabled: trusted },
			{ label: 'Database Output', icon: 'output', category: 'Console', command: 'rocketbrain.dbServices.openOutput' },
			{ label: 'Save Query', icon: 'save', category: 'Console', command: 'rocketbrain.sql.saveQuery', enabled: sqlEditor },
			{ label: 'Saved Queries', icon: 'file-code', category: 'Console', command: 'rocketbrain.sql.savedQueries', enabled: trusted },
			{ label: 'Query History', icon: 'history', category: 'Console', command: 'rocketbrain.sql.queryHistory', enabled: trusted },
			{ label: 'Format SQL', icon: 'wand', category: 'Code', command: 'rocketbrain.sql.format', enabled: sqlEditor },
			{ label: 'Open Referenced Table Data', icon: 'table', category: 'Navigate', command: 'rocketbrain.sql.openTableData', enabled: sqlEditor },
			{ label: 'Browse Database Objects', icon: 'database', category: 'Navigate', command: 'rocketbrain.db.browseObjectNames', enabled: connected },
			{ label: 'Refresh Database Objects', icon: 'refresh', category: 'Navigate', command: 'rocketbrain.db.refreshObjectMetadata', enabled: connected },
			{ label: 'Search Database Sources', icon: 'search', category: 'Navigate', command: 'rocketbrain.db.searchSources', enabled: trusted },
			{ label: 'Search Database Rows', icon: 'search', category: 'Navigate', command: 'rocketbrain.db.searchRows', enabled: connected },
			{ label: 'Explain Plan', icon: 'graph', category: 'Query', command: 'rocketbrain.sql.explainVisual', enabled: () => sqlEditor() && connected() },
			{ label: 'Explain Analyse', icon: 'graph', category: 'Query', command: 'rocketbrain.sql.measurePlan', enabled: () => sqlEditor() && connected() },
			{ label: 'Compare Plans', icon: 'graph', category: 'Query', command: 'rocketbrain.sql.comparePlans', enabled: trusted },
			{ label: 'SQL Generator', icon: 'wand', category: 'Query', command: 'rocketbrain.db.sqlGenerator', enabled: connected },
		);
		this.commonActions.push(
			{ label: 'Find in Files', icon: 'search', category: 'Find', command: 'workbench.action.findInFiles' },
			{ label: 'Replace in Files', icon: 'replace', category: 'Find', command: 'workbench.action.replaceInFiles' },
			{ label: 'Show Bookmarks', icon: 'bookmark', category: 'Navigate', command: 'rocketbrain.bookmarks.show' },
			{ label: 'Toggle Line Bookmark', icon: 'bookmark', category: 'Navigate', command: 'rocketbrain.bookmarks.toggle' },
			{ label: 'Show Git Log', icon: 'history', category: 'Version Control', command: 'rocketbrain.vcs.log.show', enabled: trusted },
			{ label: 'Show Commit', icon: 'git-commit', category: 'Version Control', command: 'rocketbrain.vcs.commit.show', enabled: trusted },
		);

		const header = this.element('div', 'rb-workbench-header');
		const modes = this.group('Workspace mode', 'rb-workbench-modes');
		this.javaMode = this.button({ label: 'Java Mode', icon: 'symbol-class', run: () => this.switchMode('java') });
		this.databaseMode = this.button({ label: 'Database Mode', icon: 'database', run: () => this.switchMode('database') });
		for (const [button, label] of [[this.javaMode, 'Java'], [this.databaseMode, 'Database']] as const) {
			button.lastElementChild!.textContent = label;
			modes.append(button);
		}
		const projectGroup = this.group('Project', 'rb-header-project');
		this.projectWidget = this.button({ label: 'Open Project', icon: 'folder', run: () => this.openProjectMenu() });
		projectGroup.append(this.projectWidget);
		const branchGroup = this.group('Version control branch', 'rb-header-branch');
		this.branchWidget = this.button({ label: 'Version Control', icon: 'source-control', run: async () => {
			await this.commands.executeCommand('git.checkout');
			await this.refreshHeaderWidgets();
		} });
		branchGroup.append(this.branchWidget);
		this.runConfigurationGroup = this.group('Run configuration', 'rb-header-run-configuration');
		this.runConfigurationWidget = this.button({ label: 'Current File', icon: 'play-circle', run: () => this.selectRunConfiguration() });
		this.runConfigurationGroup.append(this.runConfigurationWidget);

		this.javaNavigation = this.group('Java actions', 'rb-workbench-actions');
		this.toolbarButtons.set('java', new Map(this.javaActions.map(action => [action.label, this.button(action)])));
		this.toolbarMoreButtons.set('java', this.button({ label: 'More Java Actions', icon: 'ellipsis', compact: true,
			run: () => this.openMoreJavaActions() }));
		this.databaseNavigation = this.group('Database actions', 'rb-workbench-actions');
		this.toolbarButtons.set('database', new Map(this.databaseActions.map(action => [action.label, this.button(action)])));
		this.toolbarMoreButtons.set('database', this.button({ label: 'More Database Actions', icon: 'ellipsis', compact: true,
			run: () => this.openMoreDatabaseActions() }));
		this.utilityNavigation = this.group('Workspace utilities', 'rb-workbench-utilities');
		this.toolbarButtons.set('common', new Map(this.commonActions.map(action => [action.label, this.button(action)])));
		this.toolbarState = this.loadToolbarState();
		this.renderToolbar();
		const rail = this.element('nav', 'rb-workbench-tool-rail');
		rail.setAttribute('aria-label', 'Tool windows');
		this.javaToolActions = [
			this.toolWindow('Project', 'files', projectContainer, Parts.SIDEBAR_PART, 'container'),
			this.toolWindow('Structure', 'symbol-method', 'outline', Parts.AUXILIARYBAR_PART),
			this.toolWindow('Commit', 'check', gitCommitContainer, Parts.SIDEBAR_PART, 'container'),
			this.toolWindow('Run', 'play', javaRunContainer, Parts.PANEL_PART, 'container'),
			this.toolWindow('Find', 'search', 'rocketbrain.java.findResults', Parts.PANEL_PART),
			this.toolWindow('Documentation', 'book', documentationContainer, Parts.PANEL_PART, 'container'),
			this.toolWindow('Terminal', 'terminal', 'terminal', Parts.PANEL_PART),
			this.toolWindow('Problems', 'warning', 'workbench.panel.markers.view', Parts.PANEL_PART),
			this.toolWindow('Version Control', 'source-control', sourceControlContainer, Parts.SIDEBAR_PART, 'container'),
			this.toolWindow('Git Log', 'history', gitLogContainer, Parts.PANEL_PART, 'container'),
		];
		this.databaseToolActions = [
			this.toolWindow('Database Explorer', 'database', databaseContainer, Parts.SIDEBAR_PART, 'container'),
			this.toolWindow('Database Output', 'output', resultsContainer, Parts.PANEL_PART, 'container'),
			this.toolWindow('Files', 'folder', filesContainer, Parts.AUXILIARYBAR_PART, 'container'),
			this.toolWindow('Agent Sessions', 'comment-discussion', 'rocketbrain.agentSessions.view', Parts.PANEL_PART),
			this.toolWindow('Documentation', 'book', dbDocumentationContainer, Parts.PANEL_PART, 'container'),
		];
		const databaseOutputTool = this.databaseToolActions[1];
		const outputRun = databaseOutputTool.run;
		const outputPressed = databaseOutputTool.pressed;
		databaseOutputTool.pressed = () => this.resultToolWindowViewMode() === 'window' ? !!this.resultsWindowHost
			: this.configuredQueryResultsLocation() === 'services'
			? this.layout.isVisible(Parts.PANEL_PART) && this.views.isViewVisible('rocketbrain.results')
			: outputPressed?.() === true;
		databaseOutputTool.run = async () => {
			if (this.resultToolWindowViewMode() === 'window') {
				await this.extensions.activateByEvent('onView:rocketbrain.results');
				await this.commands.executeCommand(this.resultsWindowHost
					? 'rocketbrain.results.closeWindow' : 'rocketbrain.results.openWindow');
				this.updateToolButtons();
				return;
			}
			if (this.configuredQueryResultsLocation() !== 'services') return outputRun?.();
			if (databaseOutputTool.pressed?.()) this.layout.setPartHidden(true, Parts.PANEL_PART);
			else await this.views.openView('rocketbrain.results', true);
			this.updateToolButtons();
		};
		const databaseToolIds = [databaseContainer, resultsContainer, filesContainer, 'rocketbrain.agentSessions.view'];
		if (this.layoutStorage?.getItem('rocketbrain.workbench.databasePinnedTools') == null) {
			for (const id of databaseToolIds) this.pinnedDatabaseTools.add(id);
		}
		this.databaseTopTools = this.group('Database tool window bar', 'rb-database-top-tools');
		this.databaseTopTools.classList.toggle('rb-show-tool-window-names', this.showDatabaseToolWindowNames);
		this.databasePinnedTools = this.group('Pinned database tool windows', 'rb-database-pinned-tools');
		this.databaseTopActions = this.databaseToolActions.map((action, index) => {
			const id = databaseToolIds[index];
			const kind = index === 3 ? 'view' : 'container';
			const topAction: WorkbenchAction = {
				label: action.label, icon: action.icon, compact: true,
				pressed: action.pressed, run: action.run,
				dragTarget: action.dragTarget,
				contextMenu: (button, point) => this.showToolWindowContextMenu(button, action.label, id, kind,
					point, () => this.setDatabaseToolPinned(id, false)),
			};
			this.button(topAction);
			this.registerPinnedToolDrop(topAction.button!, id);
			return topAction;
		});
		this.databaseTopTools.append(this.databasePinnedTools,
			this.button({ label: 'More Database Tool Windows', icon: 'ellipsis', compact: true,
				run: () => this.openDatabaseTopMore() }));
		const databaseBarContext = (event: MouseEvent) => {
			if (this.currentMode() !== 'database' || !this.singleToolWindowBar) return;
			event.preventDefault(); event.stopPropagation();
			this.showDatabaseToolWindowBarMenu({ x: event.clientX, y: event.clientY });
		};
		this.databaseTopTools.addEventListener('contextmenu', databaseBarContext);
		this.disposables.add({ dispose: () => this.databaseTopTools.removeEventListener('contextmenu', databaseBarContext) });
		this.updateDatabasePinnedTools();
		header.append(projectGroup, branchGroup, this.runConfigurationGroup, this.databaseTopTools,
			this.javaNavigation, this.databaseNavigation, modes, this.utilityNavigation);
		header.addEventListener('contextmenu', event => {
			if (event.defaultPrevented) return;
			event.preventDefault(); event.stopPropagation();
			this.showToolbarContextMenu(event.clientX, event.clientY);
		});
		const infrastructure = this.toolWindow('Infrastructure', 'server', infrastructureContainer, Parts.SIDEBAR_PART, 'container');
		this.javaSupplementaryActions = [
			this.toolWindow('Bookmarks', 'bookmark', 'rocketbrain.bookmarks.view', Parts.SIDEBAR_PART),
			this.toolWindow('Debug', 'debug-alt', javaDebugContainer, Parts.PANEL_PART, 'container'),
			this.toolWindow('Output', 'output', 'workbench.panel.output', Parts.PANEL_PART),
			this.toolWindow('Services', 'server', 'rocketbrain.java.servicesTool', Parts.PANEL_PART),
			this.toolWindow('Java Tools', 'symbol-class', javaToolsContainer, Parts.SIDEBAR_PART, 'container'),
			this.toolWindow('Maven', 'package', mavenContainer, Parts.AUXILIARYBAR_PART, 'container'),
			this.toolWindow('Gradle', 'tools', gradleContainer, Parts.AUXILIARYBAR_PART, 'container'),
			infrastructure,
		];
		this.databaseSupplementaryActions = [
			this.toolWindow('Services', 'server', 'rocketbrain.dbServices', Parts.PANEL_PART),
			this.toolWindow('TODO', 'tasklist', todoContainer, Parts.PANEL_PART, 'container'),
			this.toolWindow('Notifications', 'bell', 'workbench.view.extension.rocketbrain-db-notifications', Parts.PANEL_PART, 'container'),
			infrastructure,
		];
		this.toolActions = [...this.javaToolActions, ...this.databaseToolActions, ...this.javaSupplementaryActions,
			...this.databaseSupplementaryActions.filter(action => action !== infrastructure)];
		this.javaTools = this.group('Java tool windows', 'rb-workbench-tool-group');
		this.javaTools.append(...this.javaToolActions.slice(0, 3).map(action => this.button(action)));
		this.javaRightTools = this.group('Java right tool windows', 'rb-workbench-tool-rail rb-workbench-right-tools');
		this.javaRightTools.append(...this.javaSupplementaryActions
			.filter(action => action.label === 'Maven' || action.label === 'Gradle').map(action => this.button(action)));
		this.javaBottomTools = this.group('Java lower tool windows', 'rb-workbench-tool-group rb-java-bottom-tools');
		this.javaBottomTools.append(this.button(this.javaActions.find(action => action.label === 'Build')!),
			...this.javaToolActions.slice(3).map(action => this.button(action)));
		this.databaseTools = this.group('Database tool windows', 'rb-workbench-tool-group');
		this.databaseTools.append(...this.databaseToolActions.map(action => this.button(action)),
			this.button(this.databaseSupplementaryActions[0]));
		this.databaseBottomTools = this.group('Database lower tool windows', 'rb-workbench-tool-group rb-database-bottom-tools');
		this.databaseBottomTools.append(this.button(this.databaseSupplementaryActions[1]),
			this.button(this.databaseSupplementaryActions[2]));
		rail.append(this.javaTools, this.databaseTools,
			this.button({ label: 'More Tools', icon: 'ellipsis', run: () => this.openMoreTools(), compact: true }),
			this.javaBottomTools, this.databaseBottomTools);

		const style = this.element('style', 'rb-workbench-style');
		style.textContent = shellStyles;
		this.root.append(style);
		this.root.append(this.javaRightTools);
		this.titleBar?.append(header);
		this.navigationBar = this.element('nav', 'rb-navigation-bar');
		this.navigationBar.setAttribute('aria-label', 'Navigation Bar');
		this.navigationBar.addEventListener('keydown', event => this.navigationBarKeydown(event));
		this.applyNavigationBarPlacement();
		this.bindNavigationBarEditor();
		const navigationBarActiveEditor = this.editors.onDidActiveEditorChange?.(() => this.bindNavigationBarEditor());
		if (navigationBarActiveEditor) this.disposables.add(navigationBarActiveEditor);
		const navigationBarWorkspace = this.workspace.onDidChangeWorkspaceFolders?.(() => this.renderNavigationBar());
		if (navigationBarWorkspace) this.disposables.add(navigationBarWorkspace);
		const fileColorWorkspace = this.workspace.onDidChangeWorkspaceFolders?.(() => void this.refreshFileColoredTab());
		if (fileColorWorkspace) this.disposables.add(fileColorWorkspace);
		activityBar?.append(rail);
		this.installHome(window);
		this.bindJavaGutterEditor();
		javaGutterOnTargetsChanged = () => this.applyJavaGutterDecorations();
		const activeEditorChange = this.editors.onDidActiveEditorChange?.(() => this.bindJavaGutterEditor());
		if (activeEditorChange) this.disposables.add(activeEditorChange);
		const fileColorEditorChange = this.editors.onDidActiveEditorChange?.(() => {
			window.setTimeout(() => void this.refreshFileColoredTab(), 0);
		});
		if (fileColorEditorChange) this.disposables.add(fileColorEditorChange);
		this.disposables.add({ dispose: () => {
			this.javaGutterEditorListener?.dispose();
			this.javaGutterModelListener?.dispose();
			this.javaGutterDecorations?.clear();
			if (javaGutterOnTargetsChanged) javaGutterOnTargetsChanged = undefined;
			this.closeJavaGutterMenu?.();
		} });
		this.installIntentionPreview();
		this.installFirstRun();
		this.installToolWindowHeaders();
		this.root.classList.toggle('rb-workbench', this.titleBar !== undefined);
		this.applyMainMenuPlacementVisuals();
		this.ensureMainMenuVisibility();
		this.root.classList.toggle('rb-toolbar-hidden', this.toolbarHidden);
		this.root.classList.toggle('rb-compact-mode', this.compactMode);
		window.setTimeout(() => void this.refreshFileColoredTab(), 0);
		if (this.statusBarHidden !== undefined && this.layout.isVisible(Parts.STATUSBAR_PART) === this.statusBarHidden) {
			this.layout.setPartHidden(this.statusBarHidden, Parts.STATUSBAR_PART);
		}
		window.requestAnimationFrame?.(() => {
			if (!this.disposed && this.titleBar) {
				this.syncCompactMenubar();
				this.layout.layout();
			}
		});
		this.disposables.add({ dispose: () => {
			this.disposed = true;
			this.closeToolbarMenu?.();
			this.closeMainGearMenu?.();
			this.root.classList.remove('rb-workbench');
			this.root.classList.remove('rb-main-menu-hamburger');
			this.root.classList.remove('rb-main-menu-merge');
			this.root.classList.remove('rb-main-menu-above');
			this.root.classList.remove('rb-navigation-top');
			this.root.classList.remove('rb-navigation-status');
			this.root.classList.remove('rb-toolbar-hidden');
			this.root.classList.remove('rb-compact-mode');
			this.root.classList.remove('rb-distraction-free');
			this.root.classList.remove('rb-presentation-mode');
			this.homeSidebar?.remove();
			this.homeEditor?.remove();
			this.firstRunOverlay?.remove();
			this.restoreFirstRunFocus();
			this.navigationBarEditorListener?.dispose();
			this.navigationBarModelListener?.dispose();
			for (const element of [style, header, rail, this.navigationBar]) {
				element.remove();
			}
		} });

		this.updateActions();
		this.updateToolButtons();
		for (const [index, action] of this.toolActions.entries()) {
			this.disposables.add(CommandsRegistry.registerCommand(`rocketbrain.desktop.toolWindow.${index}`, () => action.run?.()));
		}
		this.updateToolWindowMenu(this.currentMode());
		this.disposables.add({ dispose: () => this.clearToolWindowMenu() });
		this.updateModeMenus(this.currentMode());
		this.updateVersionControlMenu();
		this.disposables.add({ dispose: () => {
			this.projectOpenMenuItem?.dispose();
			this.findUsagesMenuItem?.dispose();
			this.projectImportMenuItem?.dispose();
			this.projectFromExistingSourcesMenuItem?.dispose();
			this.projectStructureMenuItem?.dispose();
			this.databaseScriptMenuItem?.dispose();
			this.versionControlMenuItem?.dispose();
			this.clearJetBrainsMenus();
		} });
		this.updateNamedLayoutMenu(this.currentMode());
		this.disposables.add({ dispose: () => this.clearNamedLayoutMenu() });
		this.updateViewingModeMenu();
		this.disposables.add({ dispose: () => this.clearViewingModeMenu() });
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.toggleToolWindows', () => this.toggleToolWindows()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.placeQueryResults',
			(_, location: unknown) => this.placeQueryResults(location)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.resultsWindow.mode', () =>
			this.resultToolWindowViewMode()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.resultsWindow.open',
			(_, request: unknown) => this.openResultsWindow(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.resultsWindow.setHtml',
			(_, request: unknown) => {
				const value = request as { token?: unknown; html?: unknown } | null;
				if (!this.resultsWindowHost || this.resultsWindowHost.token !== value?.token ||
					typeof value?.html !== 'string' || value.html.length > 250000) return false;
				this.resultsWindowHost.webview.setHtml(value.html);
				return true;
			}));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.resultsWindow.postMessage',
			(_, request: unknown) => {
				const value = request as { token?: unknown; message?: unknown } | null;
				return this.resultsWindowHost?.token === value?.token
					? this.resultsWindowHost.webview.postMessage(value.message) : false;
			}));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.resultsWindow.focus',
			(_, token: unknown) => {
				const host = this.resultsWindowHost;
				if (!host || host.token !== token) return false;
				host.auxiliary.window.focus(); host.webview.focus(); return true;
			}));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.resultsWindow.close',
			(_, token: unknown) => this.closeResultsWindow(token)));
		this.disposables.add({ dispose: () => { void this.closeResultsWindow(this.resultsWindowHost?.token); } });
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.inlineResults.open',
			(_, request: unknown) => this.openInlineResults(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.inlineResults.setHtml',
			(_, value: unknown) => {
				const request = typeof value === 'string' ? { html: value, resultId: this.activeInlineResult } :
					value as { html?: unknown; resultId?: unknown } | null;
				const slot = this.inlineResultSlot(request?.resultId);
				if (!slot || typeof request?.html !== 'string' || request.html.length > 200000) return false;
				slot.webview.setHtml(request.html);
				return true;
			}));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.inlineResults.postMessage',
			(_, value: unknown) => {
				const request = value && typeof value === 'object' && 'resultId' in value && 'message' in value ?
					value as { resultId: unknown; message: unknown } : { resultId: this.activeInlineResult, message: value };
				return this.inlineResultSlot(request.resultId)?.webview.postMessage(request.message) ?? false;
			}));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.inlineResults.focus', (_, resultId: unknown) => {
			const slot = this.inlineResultSlot(resultId ?? this.activeInlineResult);
			if (!slot?.zone) return false;
			slot.webview.focus(); return true;
		}));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.inlineResults.hide', (_, resultId: unknown) =>
			this.hideInlineResults(resultId)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.inlineResults.dispose', (_, resultId: unknown) =>
			this.disposeInlineResult(resultId)));
		const inlineEditorChange = this.editors.onDidActiveEditorChange?.(() => {
			for (const [key, slot] of this.inlineResultSlots) {
				if (slot.zone && this.editors.activeTextEditorControl !== slot.zone.editor) this.hideInlineResults(key);
			}
		});
		if (inlineEditorChange) this.disposables.add(inlineEditorChange);
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.toggleToolWindowBars', () => this.toggleToolWindowBars()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.toggleSingleToolWindowBar', () => this.toggleSingleToolWindowBar()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.toggleToolbar', () => this.toggleToolbar()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.hideMainMenuUnderHamburger', () =>
			this.saveMainMenuPlacement('hamburger')));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.mergeMainMenu', () =>
			this.saveMainMenuPlacement('merge')));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.showMainMenuAbove', () =>
			this.saveMainMenuPlacement('above')));
		for (const placement of ['top', 'status', 'hidden'] as const) {
			this.disposables.add(CommandsRegistry.registerCommand(`rocketbrain.desktop.navigationBar.${placement}`,
				() => this.setNavigationBarPlacement(placement)));
		}
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.navigationBar.toggleShowMembers', () =>
			this.toggleNavigationBarShowMembers()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.focusNavigationBar', () =>
			this.focusNavigationBar()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.toggleStatusBar', () => this.toggleStatusBar()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.projectViewChanged',
			(_, id: string) => this.projectViewChanged(id)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.projectScopesChanged',
			(_, scopes: unknown) => this.projectScopesChanged(scopes)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.showProjectViewList',
			() => this.showProjectViewList()));
		this.disposables.add({ dispose: () => this.closeProjectViewList?.() });
		void this.commands.executeCommand('rocketbrain.project.getView').then((id: unknown) => {
			if (typeof id === 'string') this.projectViewChanged(id);
		}).catch(() => {});
		void this.commands.executeCommand<{ scopes?: { id: string; name: string }[] }>('rocketbrain.project.scopeState')
			.then(state => { if (state?.scopes) this.projectScopesChanged(state.scopes.map(scope =>
				({ id: scope.id, label: scope.name }))); }).catch(() => {});
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.quickSwitchViewMode', () => this.quickSwitchViewMode()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.toggleDistractionFreeMode', () => this.toggleFocusViewMode('distraction')));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.togglePresentationMode', () => this.toggleFocusViewMode('presentation')));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.toggleCompactMode', () => this.toggleCompactMode()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.toggleFullScreen', () => this.toggleBuiltInViewingMode('fullscreen')));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.toggleZenMode', () => this.toggleBuiltInViewingMode('zen')));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.appearanceSettings', () =>
			this.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' })));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.hideActiveToolWindow', () => this.hideActiveToolWindow()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.resetToolWindowLayout', () => this.resetToolWindowLayout()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.saveNewLayout', () => this.saveNewLayout()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.saveCurrentLayout', () => this.saveCurrentLayout()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.quickSwitchScheme', () => this.quickSwitchScheme()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.quickSwitchLayout', () => this.quickSwitchLayout()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.captureCurrentLayout', () => this.captureCurrentLayout()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.refreshGitHeader', () => this.refreshHeaderWidgets()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.switchEditorOrTool', () => this.switchEditorOrTool()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.recentChanges', accessor => this.recentChanges(workingCopyHistory(accessor))));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.focusLastTool', () => this.focusLastTool()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.projectSpacePreview',
			(_, payload: { key: string; token: number; title: string; text: string }) => this.showProjectSpacePreview(payload)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.closeProjectSpacePreview', () => {
			this.projectSpacePreview?.close(false);
			return true;
		}));
		this.disposables.add({ dispose: () => this.projectSpacePreview?.close(false) });
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.showJavaUsagesPopup',
			(_, payload: { id: number }) => this.showJavaUsagesPopup(payload)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.updateJavaUsagesPopup',
			(_, payload: JavaUsagesPopupUpdate) => this.javaUsagesPopup?.update(payload) ?? false));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.hideJavaUsagesPopup',
			(_, payload: { id: number }) => {
				if (!this.javaUsagesPopup || this.javaUsagesPopup.id !== payload?.id) return false;
				this.javaUsagesPopup.close(false);
				return true;
			}));
		this.disposables.add({ dispose: () => this.javaUsagesPopup?.close(false) });
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.focusRunToolWindow', async () => {
			if (this.currentMode() !== 'java' || !this.isRunDetachedMode()) return false;
			await this.openRunDetachedHost();
			return !!this.runDetachedHost;
		}));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.activeToolViewMode', () => this.chooseActiveToolViewMode()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.focusProjectToolWindow', () => this.focusProjectToolWindow()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.stretchTool', (_, direction: StretchDirection) => this.stretchTool(direction)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.promptForm', (_, request: DialogRequest) => this.promptForm(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.confirmDropDialog',
			(_, request: ConfirmDropRequest) => this.confirmDropDialog(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.createDatabaseObjectDialog',
			(_, request: CreateDatabaseObjectRequest) => this.createDatabaseObjectDialog(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.executeRoutineDialog',
			(_, request: ExecuteRoutineRequest) => this.executeRoutineDialog(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.projectTrustDialog',
			(_, request: { path: string }) => this.projectTrustDialog(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.projectModelDialog',
			(_, request: { path: string; models: { file: string; model: string; label: string }[] }) =>
				this.projectModelDialog(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.buildImportSettingsDialog',
			(_, request: { path: string; model: 'maven' | 'gradle'; userSettings?: string;
				distribution?: string; gradleHome?: string; javaHome?: string }) =>
				this.buildImportSettingsDialog(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.createTestDialog',
			(_, request: { session: string; sourceClass: string; sourcePackage: string; className: string;
				destinationPackage: string; library: string; methods: { id: string; label: string }[] }) =>
				this.createTestDialog(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.existingSourcesChoiceDialog',
			(_, request: { path: string; models: { file: string; model: string; label: string }[] }) =>
				this.existingSourcesChoiceDialog(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.existingSourcesConfigurationDialog',
			(_, request: { path: string; name: string; sourceRoots: { relative: string; role: string }[] }) =>
				this.existingSourcesConfigurationDialog(request)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.cloneRepositoryDialog', () => this.openCloneRepository()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.newProjectDialog', () => this.openNewProject()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.projectStructureDialog', () => this.openProjectStructure()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.runConfigurationsDialog', (_, options?: { selectedId?: string }) =>
			this.openRunConfigurations(options)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.pickRunConfiguration', () => this.pickRunConfiguration()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.dataSourcesDialog', (_, options?: { selectedId?: string; engine?: string; startAdd?: boolean; startDuplicate?: boolean }) =>
			this.openDataSourcesAndDrivers(options)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.newDataSourceDialog', () =>
			this.openDataSourcesAndDrivers({ startAdd: true })));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.allDataSourcesMenu', () =>
			this.openAllDataSourcesMenu()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.compareOptions', () => this.compareOptions()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.acceptRightDiff', () => this.acceptRightDiff()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.showSelectedChange', () => this.showSelectedChange()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.resolveGitConflicts', accessor =>
			this.openGitConflicts(accessor.get(ISCMService))));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.settingsDialog', (accessor, options?: { page?: string; settingKey?: string; scope?: 'newProjects' }) =>
			this.openSettingsDialog(accessor.get(IConfigurationService), accessor.get(IExtensionsWorkbenchService),
				accessor.get(IExtensionGalleryService), accessor.get(IWorkbenchExtensionEnablementService),
				accessor.get(IFileDialogService), accessor.get(IKeybindingService),
				accessor.get(IKeybindingEditingService), options)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.notificationsSnapshot', () =>
			this.notificationsSnapshot()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.notificationClearOne',
			(_, id: number) => this.clearNotification(id)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.notificationsClearAll', () =>
			this.clearNotifications()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.settingsForNewProjects', () =>
			this.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'new-project-defaults', scope: 'newProjects' })));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.configureEditorTabs', () =>
			this.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' })));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.importSettingsDialog', () =>
			this.openManualSettingsImport()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.invalidateCachesDialog', () =>
			this.openInvalidateCachesDialog()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.projectAnalysisDialog', () =>
			this.openProjectAnalysisDialog()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.enableVersionControlIntegration', () =>
			this.openEnableVersionControlIntegration()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.vcsOperationsPopup', () =>
			this.openVcsOperationsPopup()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.searchEverywhereDialog',
			(_, options?: { tab?: SearchEverywhereTab }) => this.openSearchEverywhereDialog(options)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.runAnythingDialog', () =>
			this.openRunAnythingDialog()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.findInFilesDialog', () =>
			this.openFindFilesDialog(false)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.replaceInFilesDialog', () =>
			this.openFindFilesDialog(true)));
		const recordToolFocus = (event?: FocusEvent) => {
			this.recordToolFocus();
			this.scheduleProjectUnpinnedVisibility();
			this.scheduleAdditionalUnpinnedVisibility();
			const detached = this.projectDetachedHost;
			const databaseDetached = this.databaseDetachedHost;
			const target = event?.target as HTMLElement | undefined;
			if (detached?.mode === 'undock' && target?.closest?.('.monaco-editor') &&
				!detached.root.contains(target) && !this.projectDetachedOpening && !this.closeToolWindowMenu) {
				void this.hideProjectDetachedHost().catch(error => this.notifications.error(error));
			}
			if (databaseDetached?.mode === 'undock' && target?.closest?.('.monaco-editor') &&
				!databaseDetached.root.contains(target) && !this.databaseDetachedOpening && !this.closeToolWindowMenu) {
				void this.hideDatabaseDetachedHost().catch(error => this.notifications.error(error));
			}
			const runDetached = this.runDetachedHost;
			if (runDetached?.mode === 'undock' && target?.closest?.('.monaco-editor') &&
				!runDetached.root.contains(target) && !this.runDetachedOpening && !this.closeToolWindowMenu) {
				void this.hideRunDetachedHost().catch(error => this.notifications.error(error));
			}
		};
		this.root.addEventListener('focusin', recordToolFocus);
		this.disposables.add({ dispose: () => this.root.removeEventListener('focusin', recordToolFocus) });
		const hideProjectOnEditorPointer = (event: PointerEvent) => {
			const detached = this.projectDetachedHost;
			const databaseDetached = this.databaseDetachedHost;
			const runDetached = this.runDetachedHost;
			const target = event.target as HTMLElement | null;
			if (!target?.closest?.('.monaco-editor') || this.closeToolWindowMenu) return;
			if (this.currentMode() === 'database' && this.databaseToolWindowViewMode === 'dock-unpinned') {
				this.hideUnpinnedToolWindow(databaseContainer);
				return;
			}
			if (this.currentMode() === 'java' && this.runToolWindowViewMode === 'dock-unpinned') {
				this.hideUnpinnedToolWindow(javaRunContainer);
			}
			if (this.projectToolWindowViewMode === 'dock-unpinned' && this.currentMode() === 'java') {
				const part = this.projectToolPart();
				if (part && this.layout.isVisible(part) && this.views.isViewContainerVisible(projectContainer)) {
					this.layout.setPartHidden(true, part);
					this.updateToolButtons();
				}
			}
			if (detached?.mode === 'undock' && !detached.root.contains(target) && !this.projectDetachedOpening) {
				void this.hideProjectDetachedHost().catch(error => this.notifications.error(error));
			}
			if (databaseDetached?.mode === 'undock' && !databaseDetached.root.contains(target) && !this.databaseDetachedOpening) {
				void this.hideDatabaseDetachedHost().catch(error => this.notifications.error(error));
			}
			if (runDetached?.mode === 'undock' && !runDetached.root.contains(target) && !this.runDetachedOpening) {
				void this.hideRunDetachedHost().catch(error => this.notifications.error(error));
			}
		};
		this.root.addEventListener('pointerdown', hideProjectOnEditorPointer);
		this.disposables.add({ dispose: () => this.root.removeEventListener('pointerdown', hideProjectOnEditorPointer) });
		const handleWorkbenchDoubleClick = (event: MouseEvent) => {
			this.openDatabaseTableOnDoubleClick(event);
			this.onEditorTabDoubleClick(event);
		};
		this.root.addEventListener('dblclick', handleWorkbenchDoubleClick, true);
		this.disposables.add({ dispose: () => this.root.removeEventListener('dblclick', handleWorkbenchDoubleClick, true) });
		this.disposables.add(this.views.onDidChangeViewVisibility(() => {
			this.updateToolButtons();
			this.updateDatabaseQuickStart();
		}));
		this.disposables.add(this.views.onDidChangeViewContainerVisibility(event => {
			this.updateToolButtons();
			if (event.id === projectContainer && event.visible && this.projectDetachedHost) {
				window.setTimeout(() => this.rehostProjectTree(), 0);
			}
			if (event.id === databaseContainer && event.visible && this.databaseDetachedHost) {
				window.setTimeout(() => this.rehostDatabaseTree(), 0);
			}
			if (event.id === databaseContainer) this.updateDatabaseQuickStart();
			if (event.id === resultsContainer && event.visible) this.ensureInitialDatabasePanelHeight();
			if (event.id === nativeFilesContainer && event.visible) {
				void this.ensureJavaProjectVisible().catch(error => this.notifications.error(error));
			}
		}));
		this.disposables.add(this.layout.onDidChangePartVisibility(({ partId, visible }) => {
			if (partId === Parts.PANEL_PART && visible) this.ensureInitialDatabasePanelHeight();
			if (visible && toolWindowParts.some(part => part === partId)) {
				this.hiddenToolWindows = undefined;
			}
			this.updateToolButtons();
		}));
		const zenChange = this.layout.onDidChangeZenMode?.(active => {
			this.zenModeActive = active;
			this.updateViewingModeMenu();
		});
		if (zenChange) this.disposables.add(zenChange);
		this.disposables.add(this.context.onDidChangeContext(event => {
			if (event.affectsSome(viewingModeStateKeys)) this.updateViewingModeMenu();
			if (event.affectsSome(stateKeys)) {
				if (event.affectsSome(modeStateKeys)) this.syncFirstRunMode();
				this.updateActions();
				this.updateHomeVisibility();
				this.updateDatabaseQuickStart();
				this.updateVersionControlMenu();
				if (event.affectsSome(modeStateKeys)) {
					this.updateToolWindowMenu(this.currentMode());
					this.updateModeMenus(this.currentMode());
					this.updateNamedLayoutMenu(this.currentMode());
					void this.refreshFileColoredTab();
				}
				this.scheduleLayout();
			}
		}));
		const resultsLocationChanged = this.configuration.onDidChangeConfiguration?.(event => {
			if (event.affectsConfiguration(quickListsSetting)) {
				this.quickLists = readQuickLists(this.configuration.getValue?.(quickListsSetting));
				this.syncQuickListCommands();
			}
			if (event.affectsConfiguration('rocketbrain.database.showResultsIn')) {
				if (this.configuredQueryResultsLocation() !== 'editor') this.hideInlineResults();
				this.placeQueryResults(this.configuredQueryResultsLocation());
			}
			if (event.affectsConfiguration('rocketbrain.database.displayBalloonNotifications')) this.updateActions();
		});
		if (resultsLocationChanged) this.disposables.add(resultsLocationChanged);
		this.scheduleLayout();
		void this.refreshHeaderWidgets();
		this.disposables.add({ dispose: () => {
			this.fileColorGeneration++;
			const colored = this.fileColoredTab;
			if (colored && colored.element.style.backgroundColor === colored.applied) {
				colored.element.style.backgroundColor = colored.before;
			}
			this.fileColoredTab = undefined;
			this.hideInlineResults();
			for (const key of [...this.inlineResultSlots.keys()]) this.disposeInlineResult(key);
			this.closeDialog?.();
			this.closeToolWindowMenu?.();
			this.closeToolWindowDrag?.();
			if (this.projectUnpinnedFocusCheck !== undefined) window.clearTimeout(this.projectUnpinnedFocusCheck);
			if (this.additionalUnpinnedFocusCheck !== undefined) window.clearTimeout(this.additionalUnpinnedFocusCheck);
			void this.disposeProjectDetachedHost(true, false).catch(error => this.notifications.error(error));
			void this.disposeDatabaseDetachedHost(true, false).catch(error => this.notifications.error(error));
			void this.disposeRunDetachedHost(true, false).catch(error => this.notifications.error(error));
		} });
		const captureBeforeClose = () => {
			this.persistProjectDetachedBounds();
			this.persistDatabaseDetachedBounds();
			this.persistRunDetachedBounds();
			if (!this.disposed && this.appliedMode === this.currentMode()) this.captureVisibleLayoutIfChanged();
		};
		window.addEventListener('beforeunload', captureBeforeClose);
		this.disposables.add({ dispose: () => window.removeEventListener('beforeunload', captureBeforeClose) });
		const onWindowFocus = () => { void this.refreshHeaderWidgets(); };
		window.addEventListener('focus', onWindowFocus);
		this.disposables.add({ dispose: () => window.removeEventListener('focus', onWindowFocus) });
	}

	private executeRoutineDialog(request: ExecuteRoutineRequest): Promise<ExecuteRoutineResponse> {
		if (this.disposed || this.closeDialog || !request || !['function', 'procedure'].includes(request.object?.kind) ||
			!request.object.schema || !request.object.name || !Array.isArray(request.parameters) ||
			request.parameters.length > 32 || typeof request.sql !== 'string' || request.sql.length > 4096 ||
			!request.sql || typeof request.account !== 'string') {
			throw new Error('The Execute Routine request is invalid or another dialog is open.');
		}
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-execute-routine-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-confirm-drop-dialog rb-execute-routine-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Execute Routine');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title'); title.textContent = 'Execute Routine';
		const close = this.element('button', 'rb-clone-close'); close.type = 'button';
		close.textContent = '×'; close.setAttribute('aria-label', 'Close'); header.append(title, close);
		const body = this.element('div', 'rb-confirm-drop-body');
		const identity = this.element('p', 'rb-confirm-drop-object');
		identity.textContent = `${request.object.kind === 'function' ? 'Function' : 'Procedure'}: ${request.object.schema}.${request.object.name}`;
		body.append(identity);
		const parameters = request.parameters.filter(parameter => parameter.mode !== 'OUT');
		const fields: { parameter: ExecuteRoutineRequest['parameters'][number]; input: HTMLInputElement; nullChoice: HTMLInputElement }[] = [];
		for (const parameter of parameters) {
			if (!parameter || typeof parameter.name !== 'string' || typeof parameter.type !== 'string' ||
				!['IN', 'INOUT'].includes(parameter.mode) || typeof parameter.kind !== 'string') {
				throw new Error('The routine parameter signature is invalid.');
			}
			const field = this.element('div', 'rb-execute-routine-field');
			const label = this.element('label', 'rb-create-db-field');
			const caption = this.element('span', ''); caption.textContent = `${parameter.mode} ${parameter.name} · ${parameter.type}`;
			const input = this.element('input', 'rb-dialog-input'); input.type = /password|secret|token/i.test(parameter.name) ? 'password' : 'text';
			input.maxLength = 128 * 1024; input.setAttribute('aria-label', `Value for ${parameter.name}`);
			label.append(caption, input);
			const nullLabel = this.element('label', 'rb-confirm-drop-checkbox');
			const nullChoice = this.element('input', ''); nullChoice.type = 'checkbox';
			nullChoice.setAttribute('aria-label', `SQL NULL for ${parameter.name}`);
			const nullText = this.element('span', ''); nullText.textContent = 'SQL NULL';
			nullLabel.append(nullChoice, nullText); field.append(label, nullLabel); body.append(field);
			nullChoice.addEventListener('change', () => { input.disabled = nullChoice.checked; });
			fields.push({ parameter, input, nullChoice });
		}
		if (request.returns) {
			const returns = this.element('p', 'rb-confirm-drop-note');
			returns.textContent = `Returns: ${request.returns.type}`; body.append(returns);
		}
		const previewHeading = this.element('div', 'rb-confirm-drop-preview-heading');
		previewHeading.textContent = 'SQL Preview'; body.append(previewHeading);
		const preview = this.element('textarea', 'rb-confirm-drop-preview');
		preview.setAttribute('aria-label', 'SQL Preview'); preview.setAttribute('spellcheck', 'false');
		preview.readOnly = true; preview.value = request.sql; body.append(preview);
		const note = this.element('p', 'rb-confirm-drop-note');
		note.textContent = request.object.kind === 'function'
			? 'Arguments are bound privately. The function runs in a dedicated read-only transaction.'
			: 'Arguments are bound privately. This procedure can change or commit data.';
		body.append(note);
		const footer = this.element('div', 'rb-clone-footer');
		const actions = this.element('div', 'rb-clone-actions');
		const cancel = this.element('button', 'rb-dialog-button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
		const ok = this.element('button', 'rb-dialog-button rb-dialog-primary'); ok.type = 'button'; ok.textContent = 'OK';
		actions.append(cancel, ok); footer.append(actions);
		dialog.append(header, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		return new Promise(resolve => {
			let finished = false;
			const finish = (action: ExecuteRoutineResponse['action']) => {
				if (finished) return;
				finished = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
				resolve({ action, sql: preview.value, inputs: action === 'ok' ? fields.map(({ parameter, input, nullChoice }) =>
					nullChoice.checked ? { kind: 'null' } : { kind: parameter.kind, value: input.value }) : [] });
			};
			this.closeDialog = () => finish('cancel');
			close.addEventListener('click', () => finish('cancel'));
			cancel.addEventListener('click', () => finish('cancel'));
			ok.addEventListener('click', () => finish('ok'));
			dialog.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish('cancel'); }
				else if (event.key === 'Tab') {
					const focusable = [close, ...fields.flatMap(field => [field.input, field.nullChoice]), preview, cancel, ok];
					if (event.shiftKey && document.activeElement === focusable[0]) {
						event.preventDefault(); focusable.at(-1)?.focus();
					} else if (!event.shiftKey && document.activeElement === focusable.at(-1)) {
						event.preventDefault(); focusable[0].focus();
					}
				}
			});
			(fields[0]?.input || ok).focus();
		});
	}

	private createDatabaseObjectDialog(request: CreateDatabaseObjectRequest): Promise<CreateDatabaseObjectResponse> {
		if (this.disposed || this.closeDialog || !request || !['database', 'schema', 'view'].includes(request.kind) ||
			typeof request.schema !== 'string' || !request.schema || request.schema.length > 64 ||
			request.provider !== 'mysql/mariadb') {
			throw new Error('The Create request is invalid or another dialog is open.');
		}
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-create-db-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-confirm-drop-dialog rb-create-db-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		const objectLabel = request.kind === 'view' ? 'View' : request.kind === 'schema' ? 'Schema' : 'Database';
		dialog.setAttribute('aria-label', `Create ${objectLabel}`);
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title'); title.textContent = `Create ${objectLabel}`;
		const close = this.element('button', 'rb-clone-close');
		close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Close');
		header.append(title, close);
		const body = this.element('div', 'rb-confirm-drop-body');
		const nameLabel = this.element('label', 'rb-create-db-field');
		const nameText = this.element('span', ''); nameText.textContent = 'Name';
		const name = this.element('input', 'rb-dialog-input');
		name.type = 'text'; name.maxLength = 64; name.setAttribute('aria-label', 'Name');
		nameLabel.append(nameText, name); body.append(nameLabel);
		let sourceText: HTMLTextAreaElement | undefined;
		if (request.kind === 'view') {
			const sourceLabel = this.element('label', 'rb-create-db-field');
			const sourceHeading = this.element('span', ''); sourceHeading.textContent = 'Source Text';
			sourceText = this.element('textarea', 'rb-confirm-drop-preview rb-create-db-source');
			sourceText.setAttribute('aria-label', 'Source Text');
			sourceText.setAttribute('spellcheck', 'false'); sourceText.maxLength = 120 * 1024;
			sourceLabel.append(sourceHeading, sourceText); body.append(sourceLabel);
		}
		const previewHeading = this.element('div', 'rb-confirm-drop-preview-heading');
		previewHeading.textContent = 'Preview'; body.append(previewHeading);
		const preview = this.element('textarea', 'rb-confirm-drop-preview');
		preview.setAttribute('aria-label', 'Preview SQL');
		preview.setAttribute('spellcheck', 'false'); preview.maxLength = 128 * 1024; body.append(preview);
		const footer = this.element('div', 'rb-clone-footer');
		const actions = this.element('div', 'rb-clone-actions');
		const cancel = this.element('button', 'rb-dialog-button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
		const ok = this.element('button', 'rb-dialog-button rb-dialog-primary'); ok.type = 'button'; ok.textContent = 'OK';
		actions.append(cancel, ok); footer.append(actions);
		dialog.append(header, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		const quote = (value: string) => '`' + value.replaceAll('`', '``') + '`';
		const regenerate = () => {
			const selected = name.value.trim();
			preview.value = request.kind === 'view'
				? `CREATE VIEW ${quote(request.schema)}.${quote(selected)} AS\n${sourceText?.value.trim() || ''}`
				: `CREATE ${request.kind.toUpperCase()} ${quote(selected)};`;
			ok.disabled = !selected || (request.kind === 'view' && !sourceText?.value.trim());
		};
		name.addEventListener('input', regenerate); sourceText?.addEventListener('input', regenerate);
		regenerate();
		return new Promise(resolve => {
			let finished = false;
			const finish = (action: CreateDatabaseObjectResponse['action']) => {
				if (finished) return;
				finished = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
				resolve({ action, name: name.value.trim(), sourceText: sourceText?.value || '', sql: preview.value });
			};
			this.closeDialog = () => finish('cancel');
			close.addEventListener('click', () => finish('cancel'));
			cancel.addEventListener('click', () => finish('cancel'));
			ok.addEventListener('click', () => { if (!ok.disabled) finish('ok'); });
			dialog.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish('cancel'); }
				else if (event.key === 'Tab') {
					const focusable = [close, name, ...(sourceText ? [sourceText] : []), preview, cancel, ok];
					if (event.shiftKey && document.activeElement === focusable[0]) {
						event.preventDefault(); focusable.at(-1)?.focus();
					} else if (!event.shiftKey && document.activeElement === focusable.at(-1)) {
						event.preventDefault(); focusable[0].focus();
					}
				}
			});
			name.focus();
		});
	}

	private confirmDropDialog(request: ConfirmDropRequest): Promise<ConfirmDropResponse> {
		if (this.disposed || this.closeDialog || !request || !['table', 'view'].includes(request.kind) ||
			typeof request.schema !== 'string' || typeof request.name !== 'string' ||
			!request.schema || !request.name || request.schema.length > 64 || request.name.length > 64 ||
			typeof request.sql !== 'string' || request.sql.length > 4096) {
			throw new Error('The Confirm Drop request is invalid or another dialog is open.');
		}
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-confirm-drop-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-confirm-drop-dialog');
		dialog.setAttribute('role', 'dialog');
		dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Confirm Drop');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title');
		title.textContent = 'Confirm Drop';
		const close = this.element('button', 'rb-clone-close');
		close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Close');
		header.append(title, close);
		const body = this.element('div', 'rb-confirm-drop-body');
		const object = this.element('p', 'rb-confirm-drop-object');
		object.textContent = `${request.kind === 'view' ? 'View' : 'Table'}: ${request.schema}.${request.name}`;
		body.append(object);
		const qualification = this.element('label', 'rb-confirm-drop-option');
		const qualificationLabel = this.element('span', '');
		qualificationLabel.textContent = 'Qualify objects with schema names';
		const qualify = this.element('select', 'rb-dialog-input');
		qualify.setAttribute('aria-label', 'Qualify objects with schema names');
		for (const [value, label] of [['auto', 'Auto'], ['never', 'Never'], ['always', 'Always']]) {
			const option = this.element('option', ''); option.value = value; option.textContent = label;
			qualify.append(option);
		}
		qualify.value = 'auto'; qualification.append(qualificationLabel, qualify); body.append(qualification);
		const existsLabel = this.element('label', 'rb-confirm-drop-checkbox');
		const ifExists = this.element('input', ''); ifExists.type = 'checkbox';
		ifExists.setAttribute('aria-label', 'Use IF EXISTS syntax');
		const existsText = this.element('span', ''); existsText.textContent = 'Use IF EXISTS syntax';
		existsLabel.append(ifExists, existsText); body.append(existsLabel);
		const previewHeading = this.element('div', 'rb-confirm-drop-preview-heading');
		const previewLabel = this.element('span', ''); previewLabel.textContent = 'Preview';
		const openConsole = this.element('button', 'rb-confirm-drop-console');
		openConsole.type = 'button'; openConsole.textContent = 'Open query in console';
		openConsole.setAttribute('aria-label', 'Open query in console');
		previewHeading.append(previewLabel, openConsole); body.append(previewHeading);
		const preview = this.element('textarea', 'rb-confirm-drop-preview');
		preview.setAttribute('aria-label', 'Preview SQL');
		preview.setAttribute('spellcheck', 'false'); preview.maxLength = 4096; preview.value = request.sql;
		body.append(preview);
		const note = this.element('p', 'rb-confirm-drop-note');
		note.textContent = 'MySQL and MariaDB DROP commits on the server. Review the statement before clicking OK.';
		body.append(note);
		const footer = this.element('div', 'rb-clone-footer');
		const actions = this.element('div', 'rb-clone-actions');
		const cancel = this.element('button', 'rb-dialog-button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
		const ok = this.element('button', 'rb-dialog-button rb-dialog-primary'); ok.type = 'button'; ok.textContent = 'OK';
		actions.append(cancel, ok); footer.append(actions);
		dialog.append(header, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		const quote = (value: string) => '`' + value.replaceAll('`', '``') + '`';
		const regenerate = () => {
			const name = qualify.value === 'always' ? `${quote(request.schema)}.${quote(request.name)}` : quote(request.name);
			preview.value = `DROP ${request.kind.toUpperCase()}${ifExists.checked ? ' IF EXISTS' : ''} ${name};`;
		};
		qualify.addEventListener('change', regenerate);
		ifExists.addEventListener('change', regenerate);
		return new Promise(resolve => {
			let finished = false;
			const finish = (action: ConfirmDropResponse['action']) => {
				if (finished) return;
				finished = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
				resolve({ action, sql: preview.value });
			};
			this.closeDialog = () => finish('cancel');
			close.addEventListener('click', () => finish('cancel'));
			cancel.addEventListener('click', () => finish('cancel'));
			ok.addEventListener('click', () => finish('ok'));
			openConsole.addEventListener('click', () => finish('console'));
			dialog.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish('cancel'); }
				else if (event.key === 'Tab') {
					const focusable = [close, qualify, ifExists, openConsole, preview, cancel, ok];
					if (event.shiftKey && document.activeElement === focusable[0]) {
						event.preventDefault(); focusable.at(-1)?.focus();
					} else if (!event.shiftKey && document.activeElement === focusable.at(-1)) {
						event.preventDefault(); focusable[0].focus();
					}
				}
			});
			preview.focus();
		});
	}

	private promptForm(request: DialogRequest): Promise<DialogResult | undefined> {
		if (this.closeDialog || !request || typeof request.title !== 'string' || request.title.length > 160 ||
			!Array.isArray(request.fields) || request.fields.length > 24 || !Array.isArray(request.actions) ||
			request.actions.length < 1 || request.actions.length > 5) {
			throw new Error('The dialog request is invalid or another dialog is open.');
		}
		const names = new Set<string>();
		for (const field of request.fields) {
			if (!field || !/^[a-z][a-zA-Z0-9]{0,39}$/.test(field.name) || names.has(field.name) ||
				typeof field.label !== 'string' || field.label.length > 120 ||
				!['text', 'password', 'number', 'checkbox', 'select'].includes(field.type) ||
				field.type === 'select' && (!Array.isArray(field.options) || field.options.length > 100)) {
				throw new Error('The dialog contains an invalid field.');
			}
			names.add(field.name);
		}
		if (request.actions.some(action => !action || !/^[a-z][a-z-]{0,39}$/.test(action.id) ||
			typeof action.label !== 'string' || action.label.length > 120)) {
			throw new Error('The dialog contains an invalid action.');
		}
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-dialog-backdrop');
		const dialog = this.element('div', 'rb-dialog');
		dialog.setAttribute('role', 'dialog');
		dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', request.title);
		const heading = this.element('h2', 'rb-dialog-title');
		heading.textContent = request.title;
		dialog.append(heading);
		if (request.description) {
			const description = this.element('p', 'rb-dialog-description');
			description.textContent = request.description.slice(0, 600);
			dialog.append(description);
		}
		const form = this.element('form', 'rb-dialog-form');
		const controls = new Map<string, HTMLInputElement | HTMLSelectElement>();
		for (const field of request.fields) {
			const label = this.element('label', 'rb-dialog-field');
			const caption = this.element('span', 'rb-dialog-caption');
			caption.textContent = field.label;
			label.append(caption);
			const control = field.type === 'select' ? this.element('select', 'rb-dialog-input') : this.element('input', 'rb-dialog-input');
			if (control instanceof HTMLInputElement) {
				control.type = field.type === 'select' ? 'text' : field.type;
				if (field.type === 'checkbox') control.checked = field.value === true;
				else control.value = typeof field.value === 'string' ? field.value : '';
				if (field.maxLength && field.type !== 'number') control.maxLength = Math.min(field.maxLength, 4096);
			} else {
				for (const option of field.options ?? []) {
					const element = this.element('option', '');
					element.textContent = option.label.slice(0, 120);
					element.value = option.value.slice(0, 120);
					control.append(element);
				}
				control.value = typeof field.value === 'string' ? field.value : '';
			}
			if (field.placeholder) control.setAttribute('placeholder', field.placeholder.slice(0, 160));
			control.required = field.required === true;
			control.disabled = field.disabled === true;
			label.append(control);
			form.append(label);
			controls.set(field.name, control);
		}
		const footer = this.element('div', 'rb-dialog-actions');
		const buttons: HTMLButtonElement[] = [];
		for (const action of request.actions) {
			const button = this.element('button', 'rb-dialog-button');
			button.type = 'button';
			button.textContent = action.label.slice(0, 120);
			button.classList.toggle('rb-dialog-primary', action.primary === true);
			button.dataset.action = action.id;
			footer.append(button);
			buttons.push(button);
		}
		form.append(footer);
		dialog.append(form);
		backdrop.append(dialog);
		this.root.append(backdrop);
		return new Promise(resolve => {
			let finished = false;
			const finish = (result?: DialogResult) => {
				if (finished) return;
				finished = true;
				this.closeDialog = undefined;
				backdrop.remove();
				previous?.focus?.();
				resolve(result);
			};
			this.closeDialog = () => finish();
			for (const button of buttons) button.addEventListener('click', () => {
				if (button.dataset.action !== 'cancel' && button.dataset.action !== 'advanced' && !form.reportValidity()) return;
				const values: Record<string, string | boolean> = {};
				for (const [name, control] of controls) {
					values[name] = control instanceof HTMLInputElement && control.type === 'checkbox' ? control.checked : control.value;
				}
				finish({ action: button.dataset.action!, values });
			});
			dialog.addEventListener('keydown', event => {
				if (event.key === 'Escape') {
					event.preventDefault();
					event.stopPropagation();
					finish();
				} else if (event.key === 'Tab') {
					const focusable = [...controls.values(), ...buttons];
					const first = focusable[0];
					const last = focusable.at(-1);
					if (event.shiftKey && document.activeElement === first) {
						event.preventDefault();
						last?.focus();
					} else if (!event.shiftKey && document.activeElement === last) {
						event.preventDefault();
						first?.focus();
					}
				}
			});
			form.addEventListener('submit', event => {
				event.preventDefault();
				buttons.find(button => button.classList.contains('rb-dialog-primary'))?.click();
			});
			(controls.values().next().value ?? buttons[0]).focus();
		});
	}

	private async openAllDataSourcesMenu(): Promise<void> {
		if (this.closeDialog || this.disposed) return;
		let state: DataSourceHomeState | undefined;
		try { state = await this.commands.executeCommand<DataSourceHomeState>('rocketbrain.connections.homeState'); }
		catch (error) { this.notifications.error(error); return; }
		if (!state?.providers?.length || this.closeDialog || this.disposed) return;
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-datasources-menu-backdrop');
		const menu = this.element('div', 'rb-datasources-provider-menu');
		menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'All Data Sources');
		menu.tabIndex = -1;
		const sidebar = document.defaultView && this.layout.getContainer(document.defaultView, Parts.SIDEBAR_PART);
		const bounds = sidebar?.getBoundingClientRect();
		const width = document.defaultView?.innerWidth ?? 1200;
		const height = document.defaultView?.innerHeight ?? 800;
		const left = Math.max(8, Math.min((bounds?.right ?? 280) - 20, width - 252));
		const top = Math.max(46, Math.min((bounds?.top ?? 42) + 130, height - 310));
		menu.style.left = `${left}px`; menu.style.top = `${top}px`;
		menu.style.maxHeight = `${Math.max(240, height - top - 12)}px`;
		const complete = this.element('div', 'rb-datasources-provider-group');
		const completeTitle = this.element('div', 'rb-datasources-provider-group-title');
		completeTitle.textContent = 'Complete Support'; complete.append(completeTitle);
		const providers = new Map(state.providers.map(provider => [provider.name, provider]));
		const items: HTMLButtonElement[] = [];
		let otherMenu: HTMLElement | undefined;
		let active = -1;
		let otherActive = -1;
		const other = this.element('button', 'rb-datasources-provider-item');
		other.type = 'button'; other.setAttribute('role', 'menuitem');
		other.setAttribute('aria-haspopup', 'menu'); other.setAttribute('aria-expanded', 'false');
		other.setAttribute('aria-label', 'Other');
		other.textContent = 'Other';
		const arrow = this.element('span', 'codicon codicon-chevron-right');
		arrow.setAttribute('aria-hidden', 'true'); arrow.style.float = 'right'; other.append(arrow);
		const close = () => {
			if (this.closeDialog === close) this.closeDialog = undefined;
			backdrop.remove(); previous?.focus?.();
		};
		const closeOther = () => {
			otherMenu?.remove(); otherMenu = undefined; otherActive = -1;
			other.setAttribute('aria-expanded', 'false');
		};
		const makeProviderItem = (label: string, providerName: string, variant = false) => {
			const provider = providers.get(providerName);
			const available = provider?.available === true && !variant;
			const button = this.element('button', 'rb-datasources-provider-item');
			button.type = 'button'; button.setAttribute('role', 'menuitem');
			button.dataset.menuLabel = label;
			button.textContent = label;
			button.setAttribute('aria-label', label);
			button.disabled = !available;
			button.setAttribute('title', available ? 'Open data source settings' :
				variant ? 'This connection variant has no dedicated setup yet' :
				'This provider has no central data source adapter');
			if (available) button.addEventListener('click', () => {
				close(); void this.openDataSourcesAndDrivers({ engine: providerName });
			});
			return button;
		};
		for (const [label, family] of completeDataSourceMenuEntries) {
			const button = makeProviderItem(label, family, label !== family);
			items.push(button); complete.append(button);
		}
		menu.append(complete, other); items.push(other);
		const otherItems: HTMLButtonElement[] = [];
		const openOther = () => {
			if (otherMenu) return;
			otherMenu = this.element('div', 'rb-datasources-provider-menu');
			otherMenu.setAttribute('role', 'menu'); otherMenu.setAttribute('aria-label', 'Other');
			otherMenu.tabIndex = -1;
			const otherBounds = other.getBoundingClientRect();
			const submenuWidth = 174;
			const submenuHeight = Math.min(589, height - 16);
			const otherLeft = left + 242 + submenuWidth <= width - 8 ? left + 242 : Math.max(8, left - submenuWidth);
			const otherTop = Math.max(8, Math.min(otherBounds.top, height - submenuHeight - 8));
			otherMenu.style.left = `${otherLeft}px`; otherMenu.style.top = `${otherTop}px`;
			otherMenu.style.width = `${submenuWidth}px`;
			otherMenu.style.maxHeight = `${Math.min(submenuHeight, height - otherTop - 8)}px`;
			const group = this.element('div', 'rb-datasources-provider-group');
			const title = this.element('div', 'rb-datasources-provider-group-title');
			title.textContent = 'Basic Support'; group.append(title);
			otherItems.length = 0;
			for (const label of otherDataSourceMenuEntries) {
				const button = makeProviderItem(label, label);
				otherItems.push(button); group.append(button);
			}
			otherMenu.append(group); backdrop.append(otherMenu);
			other.setAttribute('aria-expanded', 'true'); otherMenu.focus();
		};
		other.addEventListener('click', () => {
			active = items.length - 1;
			if (otherMenu) { closeOther(); other.focus(); } else openOther();
		});
		const move = (options: HTMLButtonElement[], current: number, step: number) => {
			for (let attempt = 0; attempt < options.length; attempt++) {
				current = (current + step + options.length) % options.length;
				if (!options[current].disabled) { options[current].focus(); return current; }
			}
			return current;
		};
		menu.addEventListener('keydown', event => {
			if (event.key === 'Escape') {
				event.preventDefault(); event.stopPropagation();
				if (otherMenu) { closeOther(); other.focus(); } else close();
			} else if (event.key === 'ArrowRight' && (active === items.length - 1 || document.activeElement === other)) {
				event.preventDefault(); openOther();
			} else if (event.key === 'Enter' && active >= 0 && !items[active].disabled) {
				event.preventDefault(); items[active].click();
			} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault(); active = move(items, active, event.key === 'ArrowDown' ? 1 : -1);
			}
		});
		backdrop.addEventListener('keydown', event => {
			if (!otherMenu?.contains(event.target as Node)) return;
			if (event.key === 'Escape' || event.key === 'ArrowLeft') {
				event.preventDefault(); event.stopPropagation(); closeOther(); other.focus();
			} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault(); otherActive = move(otherItems, otherActive, event.key === 'ArrowDown' ? 1 : -1);
			} else if (event.key === 'Enter' && otherActive >= 0 && !otherItems[otherActive].disabled) {
				event.preventDefault(); otherItems[otherActive].click();
			}
		});
		backdrop.addEventListener('click', event => { if (event.target === backdrop) close(); });
		backdrop.append(menu); this.root.append(backdrop); this.closeDialog = close;
		document.defaultView?.requestAnimationFrame(() => menu.focus());
	}

	private async openDataSourcesAndDrivers(options: { selectedId?: string; engine?: string; startAdd?: boolean; startDuplicate?: boolean } = {}): Promise<void> {
		if (this.closeDialog || this.disposed) return;
		let state: DataSourceDialogState | undefined;
		try {
			state = await this.commands.executeCommand<DataSourceDialogState>('rocketbrain.connections.dialogOpen', options);
		} catch (error) {
			this.notifications.error(error); return;
		}
		if (!state?.sessionId) { this.notifications.error('Data Sources and Drivers is unavailable.'); return; }
		const separateCommands: Record<string, string> = {
			PostgreSQL: 'rocketbrain.jdbc.addDriver', SQLite: 'rocketbrain.sqlite.open',
			DuckDB: 'rocketbrain.duckdb.open', MongoDB: 'rocketbrain.mongodb.open'
		};
		const separateCommand = (provider: DataSourceDialogState['drivers'][number]): string | undefined =>
			separateCommands[provider.name] === provider.legacyCommand ? provider.legacyCommand : undefined;
		if (this.closeDialog || this.disposed) {
			void this.commands.executeCommand('rocketbrain.connections.dialogAction',
				{ sessionId: state.sessionId, action: 'cancel' }).then(undefined, () => {});
			return;
		}
		const sessionId = state.sessionId;
		const ownerDocument = this.root.ownerDocument;
		const previous = ownerDocument.activeElement as HTMLElement | null;
		let abandoned = false;
		const abandonOpening = () => {
			if (abandoned) return;
			abandoned = true;
			void this.commands.executeCommand('rocketbrain.connections.dialogAction',
				{ sessionId, action: 'cancel' }).then(undefined, () => {});
		};
		this.closeDialog = abandonOpening;
		let auxiliary: IAuxiliaryWindow;
		try {
			const ownerWindow = ownerDocument.defaultView!;
			const availableWidth = ownerWindow.screen?.availWidth ?? ownerWindow.innerWidth;
			const availableHeight = ownerWindow.screen?.availHeight ?? ownerWindow.innerHeight;
			auxiliary = await this.auxiliaryWindows.open({
				bounds: { width: Math.max(320, Math.min(996, availableWidth - 32)),
					height: Math.max(420, Math.min(757, availableHeight - 32)) },
				compact: true, frameless: true, nativeTitlebar: false, disableMaximize: true,
			});
		} catch (error) {
			abandonOpening();
			if (this.closeDialog === abandonOpening) this.closeDialog = undefined;
			this.notifications.error(error);
			return;
		}
		if (abandoned || this.disposed) {
			auxiliary.dispose();
			abandonOpening();
			if (this.closeDialog === abandonOpening) this.closeDialog = undefined;
			return;
		}
		const document = auxiliary.window.document;
		const mainBlocker = this.element('div', 'rb-clone-backdrop rb-datasources-main-blocker');
		mainBlocker.setAttribute('aria-hidden', 'true');
		const previousInert = this.root.inert;
		this.root.append(mainBlocker);
		this.root.inert = true;
		auxiliary.container.classList.add('rb-workbench');
		const backdrop = this.element('div', 'rb-clone-backdrop rb-datasources-backdrop rb-datasources-window-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-datasources-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Data Sources and Drivers');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title'); title.textContent = 'Data Sources and Drivers';
		const closeButton = this.element('button', 'rb-clone-close'); closeButton.type = 'button';
		closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close');
		header.append(title, closeButton);
		const body = this.element('div', 'rb-clone-body rb-datasources-body');
		const rail = this.element('nav', 'rb-datasources-rail');
		rail.setAttribute('aria-label', 'Data Sources and Drivers sections');
		const sidebar = this.element('div', 'rb-datasources-sidebar');
		const content = this.element('div', 'rb-datasources-content');
		body.append(rail, sidebar, content);
		const footer = this.element('div', 'rb-clone-footer rb-datasources-footer');
		const footerSpacer = this.element('div', 'rb-datasources-footer-spacer');
		const testAction = this.element('div', 'rb-datasources-test-action');
		const status = this.element('div', 'rb-datasources-status');
		status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
		const actions = this.element('div', 'rb-clone-actions'); footer.append(footerSpacer, testAction, status, actions);
		dialog.append(header, body, footer); backdrop.append(dialog); auxiliary.container.append(backdrop);
		let closed = false, busy = false, showingProviders = options.startAdd === true && !options.engine;
		let auxiliaryUnloaded = false, cancelWhenIdle = false;
		const auxiliaryListeners = new DisposableStore();
		let localError = '', pendingPolicy: string | undefined;
		let pendingPatch: Record<string, unknown> = {}, pendingDriverPatch: Record<string, unknown> = {};
		let driverTestOwner: string | null = null, driverTestUrl = '', driverTestUser = '', driverTestPassword = '';
		let dialogAddButton: HTMLButtonElement | undefined;
		let dialogDuplicateButton: HTMLButtonElement | undefined;
		let dialogRemoveButton: HTMLButtonElement | undefined;
		let dialogGoToDriverButton: HTMLButtonElement | undefined;
		const passwords = new Map<string, string>();
		const openComments = new Set<string>();
		let templateOverlay: HTMLElement | undefined;
		let resolveSessionModeReview: ((choice: 'keep' | 'disconnect' | null) => void) | undefined;
		let dismissTrustReview: (() => void) | undefined;
		const finish = () => {
			if (closed) return;
			resolveSessionModeReview?.(null);
			dismissTrustReview?.();
			closed = true; passwords.clear(); openComments.clear(); pendingPatch = {}; pendingDriverPatch = {}; pendingPolicy = undefined;
			driverTestUrl = ''; driverTestUser = ''; driverTestPassword = '';
			templateOverlay?.remove(); templateOverlay = undefined;
			this.closeDialog = undefined; auxiliaryListeners.dispose(); backdrop.remove();
			this.root.inert = previousInert; mainBlocker.remove();
			if (!auxiliaryUnloaded) auxiliary.dispose();
			previous?.focus?.();
		};
		const cancel = async () => {
			if (closed || busy) return;
			busy = true;
			try { await this.commands.executeCommand('rocketbrain.connections.dialogAction', { sessionId, action: 'cancel' }); }
			catch { /* Close the native dialog even if the extension has stopped. */ }
			finally { busy = false; finish(); }
		};
		this.closeDialog = () => { void cancel(); };
		auxiliaryListeners.add(auxiliary.onBeforeUnload(event => {
			if (busy) event.veto('A data source operation is still in progress.');
		}));
		auxiliaryListeners.add(auxiliary.onUnload(() => {
			auxiliaryUnloaded = true;
			if (closed) return;
			if (busy) cancelWhenIdle = true;
			else void cancel();
		}));
		const command = async (action: string, details: Record<string, unknown> = {}): Promise<boolean> => {
			if (closed) return false;
			try {
				const result = await this.commands.executeCommand<DataSourceDialogState | { closed: boolean }>(
					'rocketbrain.connections.dialogAction', { sessionId, action, ...details });
				if (!result) { localError = 'The data source action did not return a result.';
					status.textContent = localError; status.classList.add('rb-datasources-error'); return false; }
				if ('closed' in result) { finish(); return true; }
				state = result; localError = ''; render(); return true;
			} catch {
				localError = 'The data source action failed. Review the settings and try again.';
				status.textContent = localError; status.classList.add('rb-datasources-error'); return false;
			}
		};
		const flush = async (): Promise<boolean> => {
			const values = pendingPatch, driverValues = pendingDriverPatch, policy = pendingPolicy;
			pendingPatch = {}; pendingDriverPatch = {}; pendingPolicy = undefined;
			const restore = (sourceValues: Record<string, unknown>, driverEdits: Record<string, unknown>, savePolicy?: string) => {
				pendingPatch = { ...sourceValues, ...pendingPatch };
				pendingDriverPatch = { ...driverEdits, ...pendingDriverPatch };
				if (pendingPolicy === undefined) pendingPolicy = savePolicy;
				render(true);
			};
			if (Object.keys(driverValues).length) {
				if (!await command('driverEdit', { values: driverValues })) {
					restore(values, driverValues, policy); return false;
				}
			}
			if (Object.keys(values).length) {
				if (!await command('edit', { values })) {
					restore(values, {}, policy); return false;
				}
			}
			if (policy !== undefined) {
				if (!await command('passwordPolicy', { value: policy })) {
					restore({}, {}, policy); return false;
				}
			}
			return true;
		};
		const reviewSessionModeChanges = (changes: NonNullable<DataSourceDialogState['pendingSessionModeChanges']>):
			Promise<'keep' | 'disconnect' | null> => new Promise(resolve => {
			const previousFocus = document.activeElement as HTMLElement | null;
			const overlay = this.element('div', 'rb-datasources-template-overlay rb-datasources-session-overlay');
			const box = this.element('div', 'rb-datasources-template-dialog rb-datasources-session-dialog');
			box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
			box.setAttribute('aria-label', 'Apply Changes');
			const heading = this.element('h3', 'rb-datasources-heading'); heading.textContent = 'Apply Changes';
			const summary = this.element('p', 'rb-datasources-note');
			summary.textContent = changes.length === 1 ?
				`Session control changed for ${changes[0].name}.` :
				`Session control changed for ${changes.length} connected data sources.`;
			const list = this.element('ul', 'rb-datasources-session-changes');
			for (const change of changes) {
				const row = this.element('li', '');
				row.textContent = `${change.name}: ${change.from} → ${change.to}`; list.append(row);
			}
			const detail = this.element('p', 'rb-datasources-note');
			detail.textContent = 'No keeps connected sessions and their current mode until reconnect. Yes disconnects affected sessions; uncommitted transactions will roll back. Finish active or uncertain work first.';
			const buttons = this.element('div', 'rb-clone-actions');
			let done = false;
			const choose = (choice: 'keep' | 'disconnect' | null) => {
				if (done) return; done = true; resolveSessionModeReview = undefined;
				overlay.remove(); dialog.inert = false; previousFocus?.focus?.(); resolve(choice);
			};
			const button = (label: string, choice: 'keep' | 'disconnect' | null) => {
				const item = this.element('button', 'rb-clone-button'); item.type = 'button';
				item.textContent = label; item.addEventListener('click', () => choose(choice)); return item;
			};
			const no = button('No', 'keep'), yes = button('Yes', 'disconnect'), cancel = button('Cancel', null);
			buttons.append(no, yes, cancel); box.append(heading, summary, list, detail, buttons);
			overlay.append(box); backdrop.append(overlay); dialog.inert = true;
			resolveSessionModeReview = choose;
			overlay.addEventListener('click', event => { if (event.target === overlay) choose(null); });
			box.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); choose(null); }
				else if (event.key === 'Tab') {
					if (event.shiftKey && document.activeElement === no) { event.preventDefault(); cancel.focus(); }
					else if (!event.shiftKey && document.activeElement === cancel) { event.preventDefault(); no.focus(); }
				}
			});
			no.focus();
		});
		const reviewConnectionTrust = async (): Promise<boolean> => {
			if (!state?.restricted) return true;
			const folders = [...this.workspace.getWorkspace().folders];
			if (!folders.length || folders.some(folder => folder.uri.scheme !== 'file' || !folder.uri.fsPath)) {
				localError = 'Open a local project folder before connecting to a database in Safe Mode.';
				render(); return false;
			}
			const sameWorkspace = () => {
				const current = this.workspace.getWorkspace().folders;
				return current.length === folders.length && current.every((folder, index) =>
					folder.uri.scheme === 'file' && folder.uri.fsPath === folders[index].uri.fsPath);
			};
			return new Promise(resolve => {
				const previousFocus = document.activeElement as HTMLElement | null;
				const overlay = this.element('div', 'rb-datasources-template-overlay rb-datasources-trust-overlay');
				const box = this.element('div', 'rb-datasources-template-dialog rb-datasources-trust-dialog');
				box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
				box.setAttribute('aria-label', 'Trust Project to Connect');
				const heading = this.element('h3', 'rb-datasources-heading');
				heading.textContent = 'Trust Project to Connect';
				const explanation = this.element('p', 'rb-datasources-note');
				explanation.textContent = 'Connection settings, driver files, or startup scripts can run code. Trust the open project to continue, or stay in Safe Mode with database connections disabled.';
				const message = this.element('p', 'rb-datasources-template-error');
				message.setAttribute('role', 'status'); message.setAttribute('aria-live', 'polite');
				const buttons = this.element('div', 'rb-clone-actions');
				const trust = this.element('button', 'rb-clone-button rb-clone-primary');
				trust.type = 'button'; trust.textContent = 'Trust Project';
				const safe = this.element('button', 'rb-clone-button');
				safe.type = 'button'; safe.textContent = 'Stay in Safe Mode';
				buttons.append(trust, safe); box.append(heading, explanation, message, buttons);
				overlay.append(box); backdrop.append(overlay); dialog.inert = true;
				let done = false, working = false;
				const close = (approved: boolean) => {
					if (done || working) return;
					done = true; dismissTrustReview = undefined; overlay.remove(); dialog.inert = false;
					previousFocus?.focus?.(); resolve(approved);
				};
				dismissTrustReview = () => { working = false; close(false); };
				trust.addEventListener('click', () => { void (async () => {
					if (done || working) return;
					working = true; busy = true; trust.disabled = safe.disabled = true;
					message.textContent = 'Checking project trust…';
					try {
						if (!sameWorkspace()) throw new Error('The open project changed. Reopen Data Sources and Drivers.');
						const untrusted = [];
						for (const folder of folders) {
							if (!(await this.workspaceTrust.getUriTrustInfo(folder.uri)).trusted) untrusted.push(folder.uri);
						}
						if (untrusted.length) await this.workspaceTrust.setUrisTrust(untrusted, true);
						for (const folder of folders) {
							if (!(await this.workspaceTrust.getUriTrustInfo(folder.uri)).trusted)
								throw new Error('Project trust could not be confirmed.');
						}
						if (!sameWorkspace()) throw new Error('The open project changed. Reopen Data Sources and Drivers.');
						if (!await command('snapshot') || state?.restricted)
							throw new Error('Project trust is still pending. Try again.');
						if (!sameWorkspace()) throw new Error('The open project changed. Reopen Data Sources and Drivers.');
						working = false;
						close(!cancelWhenIdle && !closed);
					} catch (error) {
						message.textContent = error instanceof Error ? error.message : 'Project trust could not be confirmed.';
					} finally {
						working = false; busy = false; trust.disabled = safe.disabled = false;
						if (cancelWhenIdle && !closed) { cancelWhenIdle = false; void cancel(); }
					}
				})(); });
				safe.addEventListener('click', () => close(false));
				overlay.addEventListener('click', event => { if (event.target === overlay) close(false); });
				box.addEventListener('keydown', event => {
					if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(false); }
					else if (event.key === 'Tab') {
						if (event.shiftKey && document.activeElement === trust) { event.preventDefault(); safe.focus(); }
						else if (!event.shiftKey && document.activeElement === safe) { event.preventDefault(); trust.focus(); }
					}
				});
				trust.focus();
			});
		};
		const act = async (action: string, details: Record<string, unknown> = {}) => {
			if (busy || closed || !await reviewConnectionTrust() || closed || !await flush()) return;
			const changes = (action === 'apply' || action === 'ok') ? state?.pendingSessionModeChanges || [] : [];
			let sessionModeApplyById: Record<string, 'keep' | 'disconnect'> = {};
			if (changes.length) {
				const decision = await reviewSessionModeChanges(changes);
				if (!decision || closed) return;
				sessionModeApplyById = Object.fromEntries(changes.map(change => [change.id, decision]));
			}
			busy = true;
			if (action === 'test' || action === 'driverTest') status.textContent = 'Testing connection…';
			if (action === 'apply' || action === 'ok') status.textContent = 'Applying data sources…';
			const credentialsById: Record<string, { password: string }> = {};
			if (action === 'apply' || action === 'ok') {
				for (const [id, password] of passwords) {
					if (!['sqlserver', 'oracle', 'custom-jdbc'].includes(state?.dataSources.find(row => row.id === id)?.engine || ''))
						credentialsById[id] = { password };
				}
			}
			try {
				await command(action, action === 'test' ? { password: passwords.get(state?.selectedId ?? '') } :
					action === 'driverTest' ? { url: driverTestUrl, user: driverTestUser, password: driverTestPassword } :
					(action === 'apply' || action === 'ok') ? { credentialsById, sessionModeApplyById } : details);
				if (action === 'driverTest') driverTestPassword = '';
				if (action === 'apply' || action === 'ok') {
					for (const id of [...passwords.keys()]) if (!state?.dataSources.some(row => row.id === id && row.dirty)) passwords.delete(id);
				}
			} finally {
				busy = false;
				if (cancelWhenIdle && !closed) { cancelWhenIdle = false; void cancel(); }
				else if (!closed) render();
			}
		};
		const openSeparateSetup = async (provider: DataSourceDialogState['drivers'][number]) => {
			const legacyCommand = separateCommand(provider);
			if (busy || closed || state?.restricted || !legacyCommand || !await flush()) return;
			if (state?.actions.apply) {
				localError = 'Apply or cancel pending data source changes before opening a separate provider setup.';
				render(); return;
			}
			busy = true;
			try {
				if (await command('cancel')) {
					const args = provider.name === 'PostgreSQL' ? ['PostgreSQL'] : [];
					await this.commands.executeCommand(legacyCommand, ...args);
				}
			} catch (error) { this.notifications.error(error); }
			finally {
				busy = false;
				if (cancelWhenIdle && !closed) { cancelWhenIdle = false; void cancel(); }
			}
		};
		const makeButton = (label: string, callback: () => void, primary = false, disabled = false) => {
			const button = this.element('button', 'rb-clone-button' + (primary ? ' rb-clone-primary' : ''));
			button.type = 'button'; button.textContent = label; button.disabled = disabled;
			button.addEventListener('click', callback); return button;
		};
		const markPending = () => {
			const apply = [...actions.children].find(child => child.textContent === 'Apply') as HTMLButtonElement | undefined;
			if (apply && !state?.restricted && !busy) apply.disabled = false;
			const close = [...actions.children].find(child => child.textContent === 'Close') as HTMLButtonElement | undefined;
			if (close) close.textContent = 'Cancel';
		};
		const makeField = (label: string, value: string, changed: (next: string) => void,
			type: 'text' | 'password' | 'number' = 'text', options?: { value: string; label: string; disabled?: boolean }[]) => {
			const row = this.element('label', 'rb-datasources-field');
			const caption = this.element('span', 'rb-datasources-field-label'); caption.textContent = label;
			const input = this.element(options ? 'select' : 'input', 'rb-datasources-input') as HTMLInputElement | HTMLSelectElement;
			input.setAttribute('aria-label', label);
			if (options) {
				for (const item of options) {
					const choice = this.element('option', ''); choice.setAttribute('value', item.value);
					choice.textContent = item.label; choice.disabled = item.disabled === true; input.append(choice);
				}
				input.value = value;
				input.addEventListener('change', () => { changed(input.value); markPending(); });
			} else {
				(input as HTMLInputElement).type = type; input.value = value;
				input.addEventListener('input', () => { changed(input.value); if (type !== 'password') markPending(); });
			}
			row.append(caption, input); return row;
		};
		const openTemplateNameDialog = async (returnFocus: HTMLElement) => {
			if (templateOverlay || !state?.selected || state.restricted || busy || !await flush()) return;
			const overlay = this.element('div', 'rb-datasources-template-overlay');
			const box = this.element('div', 'rb-datasources-template-dialog');
			box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
			box.setAttribute('aria-label', 'Save Data Source as Template');
			const heading = this.element('h3', 'rb-datasources-heading');
			heading.textContent = 'Save Data Source as Template';
			const label = this.element('label', 'rb-datasources-field');
			const caption = this.element('span', 'rb-datasources-field-label'); caption.textContent = 'Name';
			const input = this.element('input', 'rb-datasources-input') as HTMLInputElement;
			input.type = 'text'; input.maxLength = 120; input.value = String(state.selected.profile.name || '');
			input.setAttribute('aria-label', 'Template name'); label.append(caption, input);
			const error = this.element('p', 'rb-datasources-template-error'); error.setAttribute('role', 'status');
			const buttons = this.element('div', 'rb-clone-actions');
			const dismiss = () => {
				overlay.remove(); templateOverlay = undefined;
				(content.querySelector<HTMLButtonElement>('.rb-datasources-save-template') || returnFocus).focus();
			};
			const save = async () => {
				if (!input.value.trim()) { error.textContent = 'Enter a template name.'; input.focus(); return; }
				if (await command('templateSave', { name: input.value })) dismiss();
				else { error.textContent = 'Review the template name and the data source URL.'; input.focus(); }
			};
			buttons.append(makeButton('OK', () => { void save(); }, true), makeButton('Cancel', dismiss));
			box.append(heading, label, error, buttons); overlay.append(box); backdrop.append(overlay);
			templateOverlay = overlay;
			overlay.addEventListener('click', event => { if (event.target === overlay) dismiss(); });
			box.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); }
				if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); void save(); }
			});
			input.focus(); input.select?.();
		};
		const render = (preserveDrafts = false) => {
			if (closed || !state) return;
			if (driverTestOwner !== (state.selectedDriverId || null)) {
				driverTestOwner = state.selectedDriverId || null;
				driverTestUrl = ''; driverTestUser = state.selectedDriver?.profile.user || ''; driverTestPassword = '';
			}
			rail.replaceChildren(); sidebar.replaceChildren(); content.replaceChildren(); actions.replaceChildren(); testAction.replaceChildren();
			if (!preserveDrafts) { pendingPatch = {}; pendingDriverPatch = {}; pendingPolicy = undefined; }
			for (const section of ['Data Sources', 'Drivers', 'Data Source Templates'] as const) {
				const button = makeButton(section, () => { void (async () => {
					if (!await flush()) return; showingProviders = false; await command('section', { value: section });
				})(); });
				button.setAttribute('aria-label', section);
				button.setAttribute('title', section);
				button.classList.add(section === 'Data Sources' ? 'rb-datasources-rail-sources' :
					section === 'Drivers' ? 'rb-datasources-rail-drivers' : 'rb-datasources-rail-templates');
				button.classList.toggle('rb-datasources-selected', state.section === section);
				rail.append(button);
			}
			const sidebarHeader = this.element('div', 'rb-datasources-sidebar-header');
			const sidebarTitle = this.element('strong', '');
			sidebarTitle.textContent = showingProviders ? 'New Data Source' : state.section;
			sidebarHeader.append(sidebarTitle); sidebar.append(sidebarHeader);
			const tools = this.element('div', 'rb-datasources-tools');
			const add = makeButton('+', () => { void (async () => { if (!await flush()) return;
				if (state?.section === 'Drivers') await command('driverAdd');
				else { showingProviders = !showingProviders; render(); }
			})(); }, false, state.restricted || busy || state.section === 'Data Source Templates');
			add.setAttribute('aria-label', state.section === 'Drivers' ? 'Add driver' : 'Add data source');
			const duplicate = makeButton('⧉', () => { void (async () => {
				if (await flush()) await command(state?.section === 'Drivers' ? 'driverDuplicate' : 'duplicate');
			})(); }, false,
				!(state.section === 'Drivers' ? state.selectedDriverId :
					state.section === 'Data Source Templates' ? null : state.selectedId) || state.restricted || busy);
			duplicate.setAttribute('aria-label', state.section === 'Drivers' ? 'Duplicate driver' : 'Duplicate data source');
			const remove = makeButton('−', () => { void (async () => {
				if (await flush()) await command(state?.section === 'Drivers' ? 'driverRemove' :
					state?.section === 'Data Source Templates' ? 'templateRemove' : 'remove');
			})(); }, false,
				!(state.section === 'Drivers' ? state.selectedDriverId :
					state.section === 'Data Source Templates' ? state.selectedTemplateId : state.selectedId) || state.restricted || busy);
			remove.setAttribute('aria-label', state.section === 'Drivers' ? 'Remove driver' :
				state.section === 'Data Source Templates' ? 'Remove template' : 'Remove data source');
			const linkedDriver = state.selected?.engine === 'custom-jdbc' ?
				state.customDrivers?.find(driver => driver.id === state?.selected?.profile.driverId && !driver.created) :
				state.drivers.find(driver => driver.dialogAdapter === state?.selected?.engine);
			const goToDriver = makeButton('↗', () => { void (async () => {
				if (!await flush() || !linkedDriver) return;
				await command(state?.selected?.engine === 'custom-jdbc' ? 'driverSelect' : 'driver',
					{ id: linkedDriver.id });
			})(); }, false, state.section !== 'Data Sources' || !linkedDriver || busy);
			goToDriver.setAttribute('aria-label', 'Go to Driver');
			goToDriver.setAttribute('title', 'Go to Driver (Ctrl+B)');
			dialogAddButton = add; dialogDuplicateButton = duplicate; dialogRemoveButton = remove;
			dialogGoToDriverButton = goToDriver;
			tools.append(add, remove, duplicate, goToDriver); sidebar.append(tools);
			const list = this.element('div', 'rb-datasources-list');
			if (state.section === 'Data Sources' && !showingProviders) {
				const heading = this.element('div', 'rb-datasources-list-heading');
				heading.textContent = 'Project Data Sources'; list.append(heading);
			}
			if (state.section === 'Data Source Templates') {
				for (const template of state.templates || []) {
					const item = this.element('button', 'rb-datasources-list-item'); item.type = 'button';
					item.textContent = template.name + (template.created ? ' *' : '');
					item.setAttribute('aria-label', template.name + ' data source template');
					item.classList.toggle('rb-datasources-selected', state.selectedTemplateId === template.id);
					item.addEventListener('click', () => { void (async () => {
						if (await flush()) await command('templateSelect', { id: template.id });
					})(); }); list.append(item);
				}
			} else if (showingProviders || state.section === 'Drivers') {
				for (const provider of state.drivers) {
					const item = this.element('button', 'rb-datasources-list-item'); item.type = 'button';
					item.textContent = provider.name;
					item.setAttribute('aria-label', provider.name + ' driver');
					item.disabled = showingProviders && !provider.dialogAdapter && !separateCommand(provider);
					item.classList.toggle('rb-datasources-selected', state.driverId === provider.id);
					item.addEventListener('click', () => { void (async () => {
						if (!await flush()) return;
						if (showingProviders && provider.dialogAdapter) {
							showingProviders = false; await command('add', { provider: provider.name });
						} else { showingProviders = false; await command('driver', { id: provider.id }); }
					})(); });
					if (!provider.dialogAdapter) item.setAttribute('title', separateCommand(provider) ?
						'Opens a separate setup; central Test and Apply are unavailable' : 'Central dialog connection is unavailable');
					list.append(item);
				}
				if (state.section === 'Drivers' && state.customDrivers?.length) {
					const heading = this.element('div', 'rb-datasources-list-heading');
					heading.textContent = 'User Drivers'; list.append(heading);
					for (const driver of state.customDrivers) {
						const item = this.element('button', 'rb-datasources-list-item'); item.type = 'button';
						item.textContent = driver.name + (driver.dirty ? ' *' : '');
						item.setAttribute('aria-label', driver.name + ' custom driver');
						item.classList.toggle('rb-datasources-selected', state.selectedDriverId === driver.id);
						item.addEventListener('click', () => { void (async () => {
							if (await flush()) await command('driverSelect', { id: driver.id });
						})(); });
						list.append(item);
					}
				}
			} else {
				for (const row of state.dataSources) {
					const item = this.element('button', 'rb-datasources-list-item'); item.type = 'button';
					item.textContent = row.name + (row.dirty ? ' *' : '');
					item.setAttribute('aria-label', row.name + ' data source');
					item.classList.toggle('rb-datasources-selected', state.selectedId === row.id);
					item.addEventListener('click', () => { void (async () => { if (await flush()) await command('select', { id: row.id }); })(); });
					list.append(item);
				}
			}
			sidebar.append(list);
			if (state.section === 'Drivers') {
				if (state.selectedDriver) {
					const driver = state.selectedDriver;
					const profile = driver.profile;
					const heading = this.element('h3', 'rb-datasources-heading'); heading.textContent = profile.name;
					content.append(heading);
					const tabs = this.element('nav', 'rb-datasources-settings-tabs'); tabs.setAttribute('role', 'tablist');
					for (const name of ['General', 'Advanced']) {
						const button = makeButton(name, () => { void (async () => {
							if (await flush()) await command('tab', { value: name });
						})(); });
						button.classList.toggle('rb-datasources-selected', state.tab === name); tabs.append(button);
					}
					content.append(tabs);
					const fields = this.element('div', 'rb-datasources-fields');
					const driverField = (label: string, key: 'name' | 'driverClass' | 'jar' | 'urlTemplate' | 'user') =>
						makeField(label, String(preserveDrafts && Object.hasOwn(pendingDriverPatch, key) ?
							pendingDriverPatch[key] : profile[key] || ''), value => { pendingDriverPatch[key] = value; });
					if (state.tab === 'General') {
						fields.append(driverField('Name', 'name'));
						fields.append(driverField('Class', 'driverClass'));
						if (!driver.created && driver.versions?.length) {
							const versionRow = this.element('label', 'rb-datasources-field rb-datasources-driver-version');
							const versionLabel = this.element('span', 'rb-datasources-field-label');
							versionLabel.textContent = 'Driver Files Version';
							const versionSelect = this.element('select', 'rb-datasources-input') as HTMLSelectElement;
							versionSelect.setAttribute('aria-label', 'Driver Files Version');
							for (const version of driver.versions) {
								const option = this.element('option', ''); option.value = version.id;
								option.textContent = version.name; versionSelect.append(option);
							}
							versionSelect.value = driver.selectedVersion || '';
							versionSelect.disabled = state.restricted || busy;
							versionSelect.addEventListener('change', () => { void (async () => {
								const versionId = versionSelect.value;
								if (busy || closed) return;
								busy = true;
								try {
									if (!await flush()) return;
									driverTestPassword = '';
									await command('driverSelectVersion', { versionId });
								} finally {
									busy = false;
									if (cancelWhenIdle && !closed) { cancelWhenIdle = false; void cancel(); }
									else if (!closed) render(Boolean(Object.keys(pendingPatch).length ||
										Object.keys(pendingDriverPatch).length || pendingPolicy !== undefined));
								}
							})(); });
							versionRow.append(versionLabel, versionSelect);
							fields.append(versionRow);
							fields.append(makeButton('Roll Back Changes', () => { void (async () => {
								if (busy || closed) return;
								busy = true;
								try {
									pendingDriverPatch = {};
									await command('driverResetChanges');
								} finally {
									busy = false;
									if (cancelWhenIdle && !closed) { cancelWhenIdle = false; void cancel(); }
									else if (!closed) render(Boolean(Object.keys(pendingPatch).length ||
										Object.keys(pendingDriverPatch).length || pendingPolicy !== undefined));
								}
							})(); }, false, state.restricted || busy));
						}
						const files = this.element('div', 'rb-datasources-general-row rb-datasources-driver-files');
						files.append(driverField('Driver JAR', 'jar'));
						files.append(makeButton('Choose JARs…', () => { void (async () => {
							if (!await flush()) return;
							try {
								const picked = await this.commands.executeCommand<string[]>('rocketbrain.jdbc.dialogPickCustomDriverJars');
								if (picked?.length) { pendingDriverPatch.jar = picked[0]; pendingDriverPatch.libraries = picked.slice(1); await flush(); }
							} catch { localError = 'Could not select JDBC driver files.'; render(); }
						})(); }, false, state.restricted || busy));
						fields.append(files);
						const libraries = this.element('label', 'rb-datasources-field rb-datasources-driver-libraries');
						const librariesLabel = this.element('span', 'rb-datasources-field-label');
						librariesLabel.textContent = 'Additional JARs';
						const librariesInput = this.element('textarea', 'rb-datasources-input rb-datasources-library-input') as HTMLTextAreaElement;
						librariesInput.setAttribute('aria-label', 'Additional JARs');
						librariesInput.value = preserveDrafts && Array.isArray(pendingDriverPatch.libraries) ?
							pendingDriverPatch.libraries.join('\n') : profile.libraries.join('\n');
						librariesInput.addEventListener('input', () => {
							pendingDriverPatch.libraries = librariesInput.value.split(/\r?\n/u).map(value => value.trim()).filter(Boolean);
							markPending();
						});
						libraries.append(librariesLabel, librariesInput); fields.append(libraries);
						fields.append(driverField('URL template', 'urlTemplate'), driverField('User', 'user'));
						const testHeading = this.element('h3', 'rb-datasources-heading rb-datasources-driver-test-heading');
						testHeading.textContent = 'Test Connection'; fields.append(testHeading);
						fields.append(makeField('JDBC URL', driverTestUrl, value => { driverTestUrl = value; }));
						fields.append(makeField('User', driverTestUser, value => { driverTestUser = value; }));
						fields.append(makeField('Password', driverTestPassword, value => { driverTestPassword = value; }, 'password'));
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = 'The test URL and password are used for this connection only.';
						fields.append(note);
					} else {
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = 'Additional JDBC driver properties are not configured here yet.';
						fields.append(note);
					}
					content.append(fields);
					if (!driver.created) content.append(makeButton('Create Data Source', () => { void (async () => {
						if (!await flush()) return;
						if (state?.actions.apply) { localError = 'Apply pending driver changes before adding a data source.'; render(); return; }
						await command('addCustomSource', { driverId: state?.selectedDriverId });
					})(); }, false, state.restricted || busy));
					if (!driver.created) content.append(makeButton('Open Connection', () => { void (async () => {
						if (!await reviewConnectionTrust() || !await flush()) return;
						if (state?.actions.apply) { localError = 'Apply pending driver changes before opening a connection.'; render(); return; }
						const id = state?.selectedDriverId;
						if (id && await command('cancel')) {
							try { await this.commands.executeCommand('rocketbrain.jdbc.openProfile', { profileId: id }); }
							catch { this.notifications.error('Could not open the saved JDBC connection.'); }
						}
					})(); }, false, busy));
				} else {
					const provider = state.drivers.find(row => row.id === state.driverId);
					const heading = this.element('h3', 'rb-datasources-heading'); heading.textContent = provider?.name || 'Drivers';
					content.append(heading);
					const description = this.element('p', 'rb-datasources-note');
					description.textContent = provider ? provider.dialogAdapter ?
						'Connection settings are available for this provider.' : separateCommand(provider) ?
						'This provider opens a separate setup. Test, Apply, and Cancel are not shared with this dialog.' :
						provider.referenceTier === 'basic' ? state.customJdbcRouteAvailable ?
						'This provider has no bundled JDBC setup. Create Data Source opens user driver settings for a local JAR and Class. Apply the driver, then enter its JDBC URL for a read-only connection.' :
						'This provider has no bundled JDBC setup. User driver setup is unavailable in this workspace.' :
						'This provider has no central dialog connection adapter yet.' :
						'Select a driver to inspect its connection availability.';
					content.append(description);
					if (provider?.dialogAdapter) content.append(makeButton('Create Data Source', () => { void command('add', { provider: provider.name }); }));
					else if (provider && separateCommand(provider)) content.append(makeButton('Open ' + provider.name + ' setup',
						() => { void openSeparateSetup(provider); }, false, state.restricted || busy));
					else if (provider?.referenceTier === 'basic') content.append(makeButton('Create Data Source',
						() => { void command('driverAdd'); }, false,
						state.restricted || busy || !state.customJdbcRouteAvailable));
				}
			} else if (state.section === 'Data Source Templates') {
				const template = state.selectedTemplate;
				if (template) {
					const heading = this.element('h3', 'rb-datasources-heading'); heading.textContent = template.name;
					content.append(heading);
					const tabs = this.element('nav', 'rb-datasources-settings-tabs'); tabs.setAttribute('role', 'tablist');
					for (const name of ['General', 'Advanced']) {
						const button = makeButton(name, () => { void command('tab', { value: name }); });
						button.classList.toggle('rb-datasources-selected', state.tab === name); tabs.append(button);
					}
					content.append(tabs);
					const fields = this.element('div', 'rb-datasources-fields');
					const display = (label: string, value: string) => {
						const row = makeField(label, value, () => {});
						const input = row.children[1] as HTMLInputElement | undefined;
						if (input) input.disabled = true;
						fields.append(row);
					};
					if (state.tab === 'General') {
						display('Driver', template.engine);
						for (const [key, value] of Object.entries(template.profile)) {
							if (key === 'jar' || key === 'provider' || value === undefined) continue;
							display(key === 'jdbcUrl' ? 'URL' : key.charAt(0).toUpperCase() + key.slice(1),
								typeof value === 'object' ? JSON.stringify(value) : String(value));
						}
					} else if (template.profile.jar) display('Driver JAR', String(template.profile.jar));
					else { const note = this.element('p', 'rb-datasources-note');
						note.textContent = 'No additional driver properties in this template.'; fields.append(note); }
					content.append(fields);
					const localNote = this.element('p', 'rb-datasources-note');
					localNote.textContent = 'Templates saved here are available on this device.';
					content.append(localNote);
					content.append(makeButton('Create Data Source', () => { void command('templateCreateSource'); },
						false, state.restricted || busy));
				} else {
					const empty = this.element('p', 'rb-datasources-note');
					empty.textContent = 'Save a data source as a template to reuse its connection settings.';
					content.append(empty);
				}
			} else if (state.selected) {
				const profile = state.selected.profile;
				const postgreSql = state.selected.engine === 'postgresql';
				const sqlite = state.selected.engine === 'sqlite';
				const duckdb = state.selected.engine === 'duckdb';
				const sqlServer = state.selected.engine === 'sqlserver';
				const oracle = state.selected.engine === 'oracle';
				const h2 = state.selected.engine === 'h2';
				const hsqldb = state.selected.engine === 'hsqldb';
				const derby = state.selected.engine === 'derby';
				const cockroach = state.selected.engine === 'cockroach';
				const firebird = state.selected.engine === 'firebird';
				const customJdbc = state.selected.engine === 'custom-jdbc';
				const profileField = (name: string, key: string, type: 'text' | 'password' | 'number' = 'text') =>
					makeField(name, type === 'password' ? passwords.get(state!.selectedId || '') || '' :
						String(preserveDrafts && Object.hasOwn(pendingPatch, key) ? pendingPatch[key] : profile[key] ?? ''), value => {
							if (type === 'password') passwords.set(state!.selectedId || '', value);
							else pendingPatch[key] = type === 'number' ? Number(value) : value;
						}, type);
				const top = this.element('div', 'rb-datasources-top');
				const name = profileField('Name', 'name'); name.classList.add('rb-datasources-top-name');
				top.append(name);
				const color = makeField('Color', String(profile.color || 'none'), value => { pendingPatch.color = value; }, 'text',
					['none', 'red', 'orange', 'yellow', 'green', 'blue', 'purple'].map(value => ({ value, label: value })));
				color.classList.add('rb-datasources-top-color');
				if (postgreSql || sqlite || duckdb || sqlServer || oracle || h2 || hsqldb || derby || cockroach || firebird || customJdbc) {
					const select = color.children[1] as HTMLSelectElement | undefined;
					if (select) { select.disabled = true; select.setAttribute('title', 'Color is unavailable for this data source'); }
				}
				top.append(color);
				const commentSupported = ['mysql', 'mariadb', 'mysql-family'].includes(state.selected.engine);
				const commentId = state.selectedId || '';
				if (commentSupported && (profile.comment || openComments.has(commentId))) {
					const comment = profileField('Comment', 'comment');
					comment.style.gridColumn = '1 / -1';
					top.append(comment);
				} else {
					const comment = makeButton('Add comment', () => { void (async () => {
						if (!await flush()) return;
						openComments.add(commentId); render();
						content.querySelector<HTMLInputElement>('input[aria-label="Comment"]')?.focus();
					})(); }, false, !commentSupported || state.restricted || busy);
					top.append(comment);
				}
				content.append(top);
				const tabsRow = this.element('div', 'rb-datasources-tabs-row');
				const tabs = this.element('nav', 'rb-datasources-settings-tabs'); tabs.setAttribute('role', 'tablist');
				for (const tab of ['General', 'Options', 'SSH/SSL', 'Schemas', 'Advanced']) {
					const button = makeButton(tab, () => { void (async () => { if (await flush()) await command('tab', { value: tab }); })(); });
					button.classList.toggle('rb-datasources-selected', state.tab === tab); tabs.append(button);
				}
				tabsRow.append(tabs);
				const template = makeButton('Save as Template', () => {
					void openTemplateNameDialog(template);
				}, false, !state.actions.saveTemplate || busy);
				template.classList.add('rb-datasources-save-template');
				tabsRow.append(template); content.append(tabsRow);
				const fields = this.element('div', 'rb-datasources-fields');
				const field = (name: string, key: string, type: 'text' | 'password' | 'number' = 'text') =>
					fields.append(profileField(name, key, type));
				if (state.tab === 'General') {
					if (customJdbc) {
						const general = this.element('div', 'rb-datasources-general');
						const row = (first: HTMLElement, second?: HTMLElement) => {
							const line = this.element('div', 'rb-datasources-general-row');
							line.append(first); if (second) { line.append(second); line.classList.add('rb-datasources-general-pair'); }
							general.append(line); return line;
						};
						const driverChoices = (state.customDrivers || []).filter(item => !item.created)
							.map(item => ({ value: item.id, label: item.name }));
						const selectedDriverId = String(profile.driverId || '');
						if (selectedDriverId && !driverChoices.some(item => item.value === selectedDriverId))
							driverChoices.unshift({ value: selectedDriverId, label: 'Missing approved driver' });
						const driver = makeField('Driver', selectedDriverId, value => { pendingPatch.driverId = value; },
							'text', driverChoices);
						row(driver, makeButton('Go to Driver', () => { void (async () => {
							if (await flush() && state?.selected?.profile.driverId)
								await command('driverSelect', { id: state.selected.profile.driverId });
						})(); }, false, !driverChoices.some(item => item.value === selectedDriverId)));
						const connectionRow = this.element('div', 'rb-datasources-general-row rb-datasources-connection-row');
						const connectionLabel = this.element('span', 'rb-datasources-field-label');
						connectionLabel.textContent = 'Connection type';
						connectionRow.append(connectionLabel, makeButton('URL only', () => {}));
						general.append(connectionRow);
						row(profileField('User', 'user'));
						const save = makeField('Save', 'never', () => {}, 'text', [{ value: 'never', label: 'Never' }]);
						const saveSelect = save.children[1] as HTMLSelectElement | undefined;
						if (saveSelect) saveSelect.disabled = true;
						row(profileField('Password', 'password', 'password'), save);
						row(profileField('URL', 'jdbcUrl'));
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = 'The JDBC URL is saved as plain text. Enter credentials in the Password field.';
						general.append(note);
						if (state.selected.driverStatus && state.selected.driverStatus !== 'ready') {
							const warning = this.element('p', 'rb-datasources-note');
							warning.textContent = state.selected.driverStatus === 'missing' ?
								'The approved driver is missing. Choose another driver.' :
								'The approved driver changed. Review its current version before reconnecting.';
							general.append(warning);
							if (state.selected.driverStatus === 'changed')
								general.append(makeButton('Use Current Driver Version', () => { void (async () => {
									if (await flush()) await command('rebindCustomSource');
								})(); }, false, state.restricted || busy));
						}
						fields.append(general);
						const saved = state.dataSources.find(item => item.id === state?.selectedId);
						if (saved && !saved.created) fields.append(makeButton('Open Connection', () => { void (async () => {
							if (!await reviewConnectionTrust() || !await flush()) return;
							if (state?.actions.apply) { localError = 'Apply pending data source changes before opening a connection.'; render(); return; }
							const id = state?.selectedId;
							if (id && await command('cancel')) {
								try { await this.commands.executeCommand('rocketbrain.jdbc.openSource', { sourceId: id }); }
								catch { this.notifications.error('Could not open the saved JDBC data source.'); }
							}
						})(); }, false, busy || saved.driverStatus !== 'ready'));
					} else if (sqlite || duckdb) {
						const general = this.element('div', 'rb-datasources-general');
						const row = (first: HTMLElement, second?: HTMLElement) => {
							const line = this.element('div', 'rb-datasources-general-row');
							line.append(first); if (second) { line.append(second); line.classList.add('rb-datasources-general-pair'); }
							general.append(line); return line;
						};
						const driverName = duckdb ? 'DuckDB' : 'SQLite';
						const driver = makeField('Driver', driverName, () => {}, 'text', [{ value: driverName, label: driverName }]);
						const driverSelect = driver.children[1] as HTMLSelectElement | undefined;
						if (driverSelect) driverSelect.disabled = true;
						row(driver);
						const connectionRow = this.element('div', 'rb-datasources-general-row rb-datasources-connection-row');
						const connectionLabel = this.element('span', 'rb-datasources-field-label');
						connectionLabel.textContent = 'Connection type';
						const choices = this.element('div', 'rb-datasources-connection-choices');
						const duckdbType = duckdb ? String(profile.connectionType || 'default') : 'default';
						if (duckdb) {
							for (const choice of [{ value: 'default', label: 'default' },
								{ value: 'in-memory', label: 'In-memory' }, { value: 'url-only', label: 'URL only' }]) {
								const button = makeButton(choice.label, () => { void (async () => {
									if (await flush()) await command('edit', { values: { connectionType: choice.value } });
								})(); }, false, state.restricted || busy);
								button.setAttribute('aria-pressed', String(duckdbType === choice.value));
								if (duckdbType === choice.value) button.classList.add('rb-datasources-selected');
								choices.append(button);
							}
						} else {
							const defaultMode = makeButton('default', () => {});
							defaultMode.setAttribute('aria-pressed', 'true'); defaultMode.classList.add('rb-datasources-selected');
							const urlMode = makeButton('URL only', () => {}, false, true);
							urlMode.title = 'URL only and in-memory SQLite databases are not available in this release.';
							choices.append(defaultMode, urlMode);
						}
						connectionRow.append(connectionLabel, choices); general.append(connectionRow);
						if (duckdb) {
							const client = profileField('DuckDB CLI', 'client');
							const pickClient = makeButton('Choose CLI…', () => { void (async () => {
								if (!await flush()) return;
								const picked = await this.commands.executeCommand<string>('rocketbrain.connections.duckDbPickClient');
								if (picked) { pendingPatch.client = picked; await flush(); }
							})(); });
							row(client, pickClient);
						}
						if (!duckdb || duckdbType === 'default') {
							const file = profileField('File', 'file');
							const browse = makeButton('Choose File…', () => { void (async () => {
								if (!await flush()) return;
								const picked = await this.commands.executeCommand<string>(duckdb ?
									'rocketbrain.connections.duckDbPickFile' : 'rocketbrain.connections.sqlitePickFile');
								if (picked) { pendingPatch.file = picked; await flush(); }
							})(); });
							row(file, browse);
						}
						if (duckdb && duckdbType === 'url-only') row(profileField('URL', 'jdbcUrl'));
						if (sqlite) {
							const url = makeField('URL', 'jdbc:sqlite:' + String(profile.file || ''), () => {});
							const urlInput = url.children[1] as HTMLInputElement | undefined;
							if (urlInput) urlInput.readOnly = true;
							row(url);
						}
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = duckdb ? duckdbType === 'in-memory' ?
							'Open an empty in-memory DuckDB for bounded read-only queries. Each query is isolated; tables created in one query are not retained.' :
							duckdbType === 'url-only' ?
							'Use jdbc:duckdb:<absolute local file> or jdbc:duckdb: for bounded read-only queries. Other URL options are unavailable.' :
							'Choose an existing local DuckDB file and installed DuckDB CLI. Test and Apply verify a bounded read-only connection.' :
							'Choose an existing local SQLite file. Test and Save verify a bounded read-only snapshot; new files, WAL mode and URL-only connections are unavailable.';
						general.append(note); fields.append(general);
						if (duckdb) {
							const saved = state.dataSources.find(row => row.id === state.selectedId);
							fields.append(makeButton('Open Read-Only Query', () => { void (async () => {
								if (!await reviewConnectionTrust() || !await flush()) return;
								if (state?.actions.apply) {
									localError = 'Apply pending data source changes before opening a query.'; render(); return;
								}
								const target = { profileId: state?.selectedId, revision: state?.selected?.revision };
								if (await command('cancel')) await this.commands.executeCommand('rocketbrain.duckdb.openSavedQuery', target);
							})(); },
								false, !saved || saved.created || saved.dirty || busy));
						}
					} else if (sqlServer || oracle) {
						const connectionType = oracle && profile.connectionType === 'service' ? 'service' : 'sid';
						const general = this.element('div', 'rb-datasources-general');
						const row = (first: HTMLElement, second?: HTMLElement) => {
							const line = this.element('div', 'rb-datasources-general-row');
							line.append(first); if (second) { line.append(second); line.classList.add('rb-datasources-general-pair'); }
							general.append(line); return line;
						};
						const driverName = sqlServer ? 'Microsoft SQL Server' : 'Oracle';
						const driver = makeField('Driver', driverName, () => {}, 'text',
							[{ value: driverName, label: driverName }]);
						const driverSelect = driver.children[1] as HTMLSelectElement | undefined;
						if (driverSelect) driverSelect.disabled = true;
						row(driver);
						const connectionRow = this.element('div', 'rb-datasources-general-row rb-datasources-connection-row');
						const connectionLabel = this.element('span', 'rb-datasources-field-label');
						connectionLabel.textContent = 'Connection type';
						const choices = this.element('div', 'rb-datasources-connection-choices');
						if (sqlServer) {
							const defaultMode = makeButton('default', () => {});
							defaultMode.setAttribute('aria-pressed', 'true'); defaultMode.classList.add('rb-datasources-selected');
							const urlMode = makeButton('URL only', () => {}, false, true);
							urlMode.title = 'URL only is not available for this SQL Server connection.';
							choices.append(defaultMode, urlMode);
						} else {
							for (const choice of [{ value: 'sid', label: 'SID' }, { value: 'service', label: 'Service name' },
								{ value: 'tns', label: 'TNS' }, { value: 'long', label: 'Long' }, { value: 'url-only', label: 'URL only' }]) {
								const button = makeButton(choice.label, () => { void (async () => {
									if (await flush()) await command('edit', { values: { connectionType: choice.value } });
								})(); });
								button.disabled = !['sid', 'service'].includes(choice.value);
								button.setAttribute('aria-pressed', String(connectionType === choice.value));
								button.classList.toggle('rb-datasources-selected', connectionType === choice.value);
								if (button.disabled) button.title = 'This Oracle connection type is unavailable';
								choices.append(button);
							}
						}
						connectionRow.append(connectionLabel, choices); general.append(connectionRow);
						row(profileField('Host', 'host'), profileField('Port', 'port', 'number'));
						if (sqlServer) row(profileField('Instance', 'instance'));
						if (oracle) row(profileField(connectionType === 'sid' ? 'SID' : 'Service', connectionType));
						const authentication = makeField('Authentication', 'user-password', () => {}, 'text',
							[{ value: 'user-password', label: 'User & Password' }]);
						const authSelect = authentication.children[1] as HTMLSelectElement | undefined;
						if (authSelect) authSelect.disabled = true;
						row(authentication);
						row(profileField('User', 'user'));
						const save = makeField('Save', 'never', () => {}, 'text', [{ value: 'never', label: 'Never' }]);
						const saveSelect = save.children[1] as HTMLSelectElement | undefined;
						if (saveSelect) saveSelect.disabled = true;
						row(profileField('Password', 'password', 'password'), save);
						if (sqlServer) row(profileField('Database', 'database'));
						const url = makeField('URL', String(profile.jdbcUrl || ''), () => {});
						const urlInput = url.children[1] as HTMLInputElement | undefined;
						if (urlInput) urlInput.readOnly = true;
						row(url);
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = sqlServer ?
							'Default TCP connection with Microsoft JDBC driver. A named instance uses instance discovery with Port left at 1433; clear Instance to connect by port. TLS certificate verification is required. URL only and other authentication modes are unavailable.' :
							'Oracle Thin with SID or Service name and User & Password is available. TNS, Long, URL only, OCI, SYSDBA, SYSOPER, Kerberos, No auth, and SSL are unavailable.';
						general.append(note); fields.append(general);
					} else if (h2) {
						const connectionType = String(profile.connectionType || 'remote');
						const general = this.element('div', 'rb-datasources-general');
						const row = (first: HTMLElement, second?: HTMLElement) => {
							const line = this.element('div', 'rb-datasources-general-row');
							line.append(first); if (second) { line.append(second); line.classList.add('rb-datasources-general-pair'); }
							general.append(line); return line;
						};
						const driver = makeField('Driver', 'H2', () => {}, 'text', [{ value: 'H2', label: 'H2' }]);
						const driverSelect = driver.children[1] as HTMLSelectElement | undefined;
						if (driverSelect) driverSelect.disabled = true;
						row(driver);
						const connectionRow = this.element('div', 'rb-datasources-general-row rb-datasources-connection-row');
						const connectionLabel = this.element('span', 'rb-datasources-field-label');
						connectionLabel.textContent = 'Connection type';
						const choices = this.element('div', 'rb-datasources-connection-choices');
						for (const choice of [{ value: 'remote', label: 'Remote' },
							{ value: 'in-memory', label: 'In-memory' },
							{ value: 'embedded', label: 'Embedded' },
							{ value: 'url-only', label: 'URL only' }]) {
							const button = makeButton(choice.label, () => { void (async () => {
								if (await flush()) await command('edit', { values: { connectionType: choice.value } });
							})(); });
							button.disabled = choice.value === 'in-memory';
							if (button.disabled) button.title = 'In-memory requires a persistent JDBC worker; separate requests cannot keep the database.';
							button.setAttribute('aria-pressed', String(connectionType === choice.value));
							button.classList.toggle('rb-datasources-selected', connectionType === choice.value);
							choices.append(button);
						}
						connectionRow.append(connectionLabel, choices); general.append(connectionRow);
						if (connectionType === 'remote') {
							row(profileField('Host', 'host'), profileField('Port', 'port', 'number'));
							row(profileField('Database', 'database'));
						} else if (connectionType === 'embedded') {
							const browse = makeButton('Choose existing file…', () => { void (async () => {
								if (!await flush()) return;
								const picked = await this.commands.executeCommand<string>('rocketbrain.connections.h2PickFile');
								if (picked) { pendingPatch.file = picked; await flush(); }
							})(); });
							row(profileField('H2 .mv.db file', 'file'), browse);
						}
						const authentication = makeField('Authentication', 'user-password', () => {}, 'text',
							[{ value: 'user-password', label: 'User & Password' }]);
						const authSelect = authentication.children[1] as HTMLSelectElement | undefined;
						if (authSelect) authSelect.disabled = true;
						row(authentication);
						row(profileField('User', 'user'));
						const save = makeField('Save', 'never', () => {}, 'text', [{ value: 'never', label: 'Never' }]);
						const saveSelect = save.children[1] as HTMLSelectElement | undefined;
						if (saveSelect) saveSelect.disabled = true;
						row(profileField('Password', 'password', 'password'), save);
						const url = makeField('URL', String(profile.jdbcUrl || ''), value => { pendingPatch.jdbcUrl = value; });
						const urlInput = url.children[1] as HTMLInputElement | undefined;
						if (urlInput) urlInput.readOnly = connectionType !== 'url-only';
						row(url);
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = 'Remote currently supports loopback TCP only. Embedded and URL only accept existing local files in read-only mode. In-memory needs a persistent JDBC worker. Test and Apply review the exact local driver JAR.';
						general.append(note); fields.append(general);
					} else if (hsqldb || derby) {
						const connectionType = String(profile.connectionType || (derby ? 'embedded' : 'remote'));
						const general = this.element('div', 'rb-datasources-general');
						const row = (first: HTMLElement, second?: HTMLElement) => {
							const line = this.element('div', 'rb-datasources-general-row');
							line.append(first); if (second) { line.append(second); line.classList.add('rb-datasources-general-pair'); }
							general.append(line); return line;
						};
						const engineName = derby ? 'Derby' : 'HSQLDB';
						const localDriver = engineName + ' (Local)', remoteDriver = engineName + (derby ? ' (Remote · unavailable)' : ' (Remote)');
						const driver = makeField('Driver', connectionType === 'embedded' ? localDriver : remoteDriver, value => {
							void (async () => { if (await flush()) await command('edit', {
								values: { connectionType: value === localDriver ? 'embedded' : 'remote' }
							}); })();
						}, 'text', [{ value: localDriver, label: localDriver },
							{ value: remoteDriver, label: remoteDriver }]);
						row(driver);
						const mode = this.element('div', 'rb-datasources-general-row rb-datasources-connection-row');
						const label = this.element('span', 'rb-datasources-field-label'); label.textContent = 'Connection type';
						const choices = this.element('div', 'rb-datasources-connection-choices');
						const available = connectionType === 'embedded' ?
							[{ name: 'Embedded', active: true }, { name: 'In-memory', active: false }, { name: 'URL only', active: false }] :
							[{ name: 'default', active: true }, { name: 'URL only', active: false }];
						for (const choice of available) {
							const button = makeButton(choice.name, () => {}, false, !choice.active);
							button.setAttribute('aria-pressed', String(choice.active));
							button.classList.toggle('rb-datasources-selected', choice.active);
							if (!choice.active) button.title = choice.name === 'In-memory' ?
								'In-memory is not available in this connection route.' : 'URL only requires separate URL validation.';
							choices.append(button);
						}
						mode.append(label, choices); general.append(mode);
						if (connectionType === 'embedded') {
							const browse = makeButton('Choose directory…', () => { void (async () => {
								if (!await flush()) return;
								const picked = await this.commands.executeCommand<string>(derby ?
									'rocketbrain.connections.derbyPickDatabase' : 'rocketbrain.connections.hsqldbPickDirectory');
								if (picked) { pendingPatch.path = picked; await flush(); }
							})(); });
							row(profileField('Path', 'path'), browse);
							if (!derby) row(profileField('Database', 'database'));
							const ifExists = makeField(derby ? 'Create Database' : 'If Exists', derby ? 'false' : 'true',
								() => {}, 'text', derby ? [{ value: 'false', label: 'Off' }] : [{ value: 'true', label: 'On' }]);
							const select = ifExists.children[1] as HTMLSelectElement | undefined;
							if (select) select.disabled = true;
							row(ifExists);
						} else {
							row(profileField('Host', 'host'), profileField('Port', 'port', 'number'));
							row(profileField('Database', 'database'));
						}
						const auth = makeField('Authentication', 'user-password', () => {}, 'text',
							[{ value: 'user-password', label: 'User & Password' }]);
						const authSelect = auth.children[1] as HTMLSelectElement | undefined;
						if (authSelect) authSelect.disabled = true;
						row(auth); row(profileField('User', 'user'));
						const save = makeField('Save', 'never', () => {}, 'text', [{ value: 'never', label: 'Never' }]);
						const saveSelect = save.children[1] as HTMLSelectElement | undefined;
						if (saveSelect) saveSelect.disabled = true;
						row(profileField('Password', 'password', 'password'), save);
						const displayUrl = derby ? connectionType === 'embedded' ?
							(profile.path ? 'jdbc:derby:' + String(profile.path).replaceAll('\\', '/') : '') :
							`jdbc:derby://${profile.host || '127.0.0.1'}:${profile.port || 1527}/${profile.database || ''}` :
							String(profile.jdbcUrl || '');
						const url = makeField('URL', displayUrl, () => {});
						const urlInput = url.children[1] as HTMLInputElement | undefined;
						if (urlInput) urlInput.readOnly = true;
						row(url);
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = derby ?
							'Embedded opens an existing Derby database directory with one read-only JDBC session. Remote, In-memory, and URL only are unavailable.' :
							'Embedded opens an existing database without creating files. Remote uses loopback HSQL protocol. In-memory and URL only are unavailable in this read-only route.';
						general.append(note); fields.append(general);
					} else if (firebird) {
						const general = this.element('div', 'rb-datasources-general');
						const row = (first: HTMLElement, second?: HTMLElement) => {
							const line = this.element('div', 'rb-datasources-general-row');
							line.append(first); if (second) { line.append(second); line.classList.add('rb-datasources-general-pair'); }
							general.append(line); return line;
						};
						const driver = makeField('Driver', 'Firebird (Basic)', () => {}, 'text',
							[{ value: 'Firebird (Basic)', label: 'Firebird (Basic)' }]);
						const driverSelect = driver.children[1] as HTMLSelectElement | undefined;
						if (driverSelect) driverSelect.disabled = true;
						row(driver);
						const connectionRow = this.element('div', 'rb-datasources-general-row rb-datasources-connection-row');
						const connectionLabel = this.element('span', 'rb-datasources-field-label');
						connectionLabel.textContent = 'Connection type';
						const choices = this.element('div', 'rb-datasources-connection-choices');
						const defaultMode = makeButton('default', () => {});
						defaultMode.setAttribute('aria-pressed', 'true'); defaultMode.classList.add('rb-datasources-selected');
						const urlMode = makeButton('URL only', () => {}, false, true);
						urlMode.title = 'URL only and native or embedded Firebird connections are unavailable in this route.';
						choices.append(defaultMode, urlMode); connectionRow.append(connectionLabel, choices);
						general.append(connectionRow);
						row(profileField('Host', 'host'), profileField('Port', 'port', 'number'));
						row(profileField('Database', 'database'));
						const authentication = makeField('Authentication', 'user-password', () => {}, 'text',
							[{ value: 'user-password', label: 'User & Password' }]);
						const authSelect = authentication.children[1] as HTMLSelectElement | undefined;
						if (authSelect) authSelect.disabled = true;
						row(authentication);
						row(profileField('User', 'user'));
						const save = makeField('Save', 'never', () => {}, 'text', [{ value: 'never', label: 'Never' }]);
						const saveSelect = save.children[1] as HTMLSelectElement | undefined;
						if (saveSelect) saveSelect.disabled = true;
						row(profileField('Password', 'password', 'password'), save);
						const url = makeField('URL', String(profile.jdbcUrl || ''), () => {});
						const urlInput = url.children[1] as HTMLInputElement | undefined;
						if (urlInput) urlInput.readOnly = true;
						row(url);
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = 'Jaybird TCP connection. Database accepts a Firebird alias or absolute .fdb server path. The console accepts simple SELECT of observed tables and views. SELECT can invoke server-side code with effects; use a least-privilege database account.';
						general.append(note); fields.append(general);
					} else if (cockroach) {
						const general = this.element('div', 'rb-datasources-general');
						const row = (first: HTMLElement, second?: HTMLElement) => {
							const line = this.element('div', 'rb-datasources-general-row');
							line.append(first); if (second) { line.append(second); line.classList.add('rb-datasources-general-pair'); }
							general.append(line); return line;
						};
						const driver = makeField('Driver', 'CockroachDB', () => {}, 'text',
							[{ value: 'CockroachDB', label: 'CockroachDB' }]);
						const driverSelect = driver.children[1] as HTMLSelectElement | undefined;
						if (driverSelect) driverSelect.disabled = true;
						row(driver);
						const connectionRow = this.element('div', 'rb-datasources-general-row rb-datasources-connection-row');
						const connectionLabel = this.element('span', 'rb-datasources-field-label');
						connectionLabel.textContent = 'Connection type';
						const choices = this.element('div', 'rb-datasources-connection-choices');
						const defaultMode = makeButton('default', () => {});
						defaultMode.setAttribute('aria-pressed', 'true'); defaultMode.classList.add('rb-datasources-selected');
						const urlMode = makeButton('URL only', () => {}, false, true);
						urlMode.title = 'CockroachDB URL only is unavailable; credentials in a JDBC URL can be stored in plain text.';
						choices.append(defaultMode, urlMode); connectionRow.append(connectionLabel, choices);
						general.append(connectionRow);
						row(profileField('Host', 'host'), profileField('Port', 'port', 'number'));
						row(makeField('Authentication', String(profile.authMode || 'no-auth'), value => {
							pendingPatch.authMode = value;
							if (value === 'no-auth') passwords.delete(state?.selectedId || '');
							void flush();
						}, 'text', [{ value: 'user-password', label: 'User & Password' },
							{ value: 'no-auth', label: 'No auth' },
							{ value: 'pgpass', label: 'pgpass (unavailable)', disabled: true }]));
						row(profileField('User', 'user'));
						const password = profileField('Password', 'password', 'password');
						if (profile.authMode === 'no-auth') {
							const input = password.children[1] as HTMLInputElement | undefined;
							if (input) input.disabled = true;
						}
						const save = makeField('Save', 'never', () => {}, 'text', [{ value: 'never', label: 'Never' }]);
						const saveSelect = save.children[1] as HTMLSelectElement | undefined;
						if (saveSelect) saveSelect.disabled = true;
						row(password, save);
						row(profileField('Database', 'database'));
						const url = makeField('URL', String(profile.jdbcUrl || ''), () => {});
						const urlInput = url.children[1] as HTMLInputElement | undefined;
						if (urlInput) urlInput.readOnly = true;
						row(url);
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = 'The JDBC URL is computed from Host, Port, Database and the verified TLS setting. Serverless cluster options are unavailable.';
						general.append(note); fields.append(general);
					} else if (postgreSql) {
						const connectionType = profile.connectionType === 'url-only' ? 'url-only' : 'default';
						const general = this.element('div', 'rb-datasources-general');
						const row = (first: HTMLElement, second?: HTMLElement) => {
							const line = this.element('div', 'rb-datasources-general-row');
							line.append(first); if (second) { line.append(second); line.classList.add('rb-datasources-general-pair'); }
							general.append(line); return line;
						};
						const driver = makeField('Driver', 'PostgreSQL', () => {}, 'text', [{ value: 'PostgreSQL', label: 'PostgreSQL' }]);
						const driverSelect = driver.children[1] as HTMLSelectElement | undefined;
						if (driverSelect) { driverSelect.disabled = true; driverSelect.setAttribute('title', 'Change the approved driver in Driver Versions'); }
						row(driver);
						const connectionRow = this.element('div', 'rb-datasources-general-row rb-datasources-connection-row');
						const connectionLabel = this.element('span', 'rb-datasources-field-label');
						connectionLabel.textContent = 'Connection type';
						const connectionChoices = this.element('div', 'rb-datasources-connection-choices');
						for (const choice of [{ value: 'default', label: 'default' }, { value: 'url-only', label: 'URL only' }]) {
							const button = makeButton(choice.label, () => { void (async () => {
								if (await flush()) await command('edit', { values: { connectionType: choice.value } });
							})(); });
							button.setAttribute('aria-pressed', String(connectionType === choice.value));
							button.classList.toggle('rb-datasources-selected', connectionType === choice.value);
							connectionChoices.append(button);
						}
						connectionRow.append(connectionLabel, connectionChoices); general.append(connectionRow);
						const host = profileField('Host', 'host');
						const port = profileField('Port', 'port', 'number');
						if (connectionType === 'url-only') {
							for (const control of [host.children[1], port.children[1]] as HTMLInputElement[]) control.disabled = true;
						}
						row(host, port);
						const authentication = makeField('Authentication', 'user-password', () => {}, 'text',
							[{ value: 'user-password', label: 'User & Password' }]);
						const authSelect = authentication.children[1] as HTMLSelectElement | undefined;
						if (authSelect) { authSelect.disabled = true; authSelect.setAttribute('title', 'Other PostgreSQL authentication modes are unavailable'); }
						row(authentication);
						row(profileField('User', 'user'));
						const save = makeField('Save password', preserveDrafts && pendingPolicy !== undefined ? pendingPolicy :
							state.selected.passwordPolicy, value => { pendingPolicy = value; }, 'text',
							state.passwordPolicies.map(policy => ({ value: policy.id,
								label: policy.id === 'forSession' ? 'For session' :
									policy.id === 'untilRestart' ? 'Until restart' :
										policy.id === 'forever' ? 'Forever' : 'Never', disabled: !policy.enabled })));
						save.children[0].textContent = 'Save';
						row(profileField('Password', 'password', 'password'), save);
						const database = profileField('Database', 'database');
						if (connectionType === 'url-only') {
							const control = database.children[1] as HTMLInputElement | undefined; if (control) control.disabled = true;
						}
						row(database);
						const preview = `jdbc:postgresql://${String(profile.host || '')}:${String(profile.port || '')}/${String(profile.database || '')}`;
						const url = makeField('URL', String(profile.jdbcUrl || preview), value => { pendingPatch.jdbcUrl = value; });
						const urlInput = url.children[1] as HTMLInputElement | undefined;
						if (urlInput) urlInput.readOnly = connectionType !== 'url-only';
						row(url);
						const note = this.element('p', 'rb-datasources-note');
							note.textContent = connectionType === 'url-only' ?
							'URL only accepts one PostgreSQL host, an explicit port, and a database. TLS and schema settings remain separate.' :
							'URL preview only. Connection security and schema settings are applied when connecting.';
						general.append(note); fields.append(general);
					} else {
						const providerId = profile.provider === 'mariadb' || state.selected.engine === 'mariadb' ? 'mariadb' :
							profile.provider === 'mysql' || state.selected.engine === 'mysql' ? 'mysql' : 'mysql-family';
						const provider = providerId === 'mariadb' ? 'MariaDB' :
							providerId === 'mysql' ? 'MySQL' : 'MySQL / MariaDB';
						const connectionType = String(profile.connectionType || 'default');
						const general = this.element('div', 'rb-datasources-general');
						const row = (first: HTMLElement, second?: HTMLElement) => {
							const line = this.element('div', 'rb-datasources-general-row');
							line.append(first); if (second) { line.append(second); line.classList.add('rb-datasources-general-pair'); }
							general.append(line); return line;
						};
						const driver = makeField('Driver', providerId, value => { pendingPatch.provider = value; void flush(); },
							'text', providerId === 'mysql-family' ? [
								{ value: 'mysql-family', label: 'MySQL / MariaDB' },
								{ value: 'mysql', label: 'MySQL' }, { value: 'mariadb', label: 'MariaDB' }
							] : [{ value: providerId, label: provider }]);
						const driverSelect = driver.children[1] as HTMLSelectElement | undefined;
						if (driverSelect) {
							driverSelect.disabled = providerId !== 'mysql-family';
							driverSelect.setAttribute('title', providerId === 'mysql-family' ?
								'This saved source predates provider identity; choose its verified database engine' :
								'Rocketbrain uses its bundled MySQL-compatible driver');
						}
						row(driver);
						const connectionRow = this.element('div', 'rb-datasources-general-row rb-datasources-connection-row');
						const connectionLabel = this.element('span', 'rb-datasources-field-label');
						connectionLabel.textContent = 'Connection type';
						const choices = this.element('div', 'rb-datasources-connection-choices');
						for (const choice of [{ value: 'default', label: 'default' },
							{ value: 'unix-socket', label: 'Unix Socket' }, { value: 'url-only', label: 'URL only' }]) {
							const button = makeButton(choice.label, () => { void (async () => {
								if (await flush()) await command('edit', { values: { connectionType: choice.value } });
							})(); });
							button.setAttribute('aria-pressed', String(connectionType === choice.value));
							button.classList.toggle('rb-datasources-selected', connectionType === choice.value);
							if (providerId === 'mysql-family' && choice.value === 'url-only') button.disabled = true;
							choices.append(button);
						}
						connectionRow.append(connectionLabel, choices); general.append(connectionRow);
						if (connectionType === 'default') row(profileField('Host', 'host'), profileField('Port', 'port', 'number'));
						if (connectionType === 'unix-socket') row(makeField('Socket', String(profile.socketPath || ''),
							value => { pendingPatch.socketPath = value; }));
						const authMode = String(profile.authMode || 'user-password');
						const authentication = makeField('Authentication', authMode, value => {
							pendingPatch.authMode = value;
							if (value === 'no-auth') passwords.delete(state!.selectedId || '');
							void flush();
						}, 'text', [
							{ value: 'user-password', label: 'User & Password' },
							{ value: 'no-auth', label: 'No auth' },
							...(authMode === 'advanced' ? [{ value: 'advanced', label: 'Configured advanced auth' }] : [])
						]);
						const authSelect = authentication.children[1] as HTMLSelectElement | undefined;
						if (authSelect && authMode === 'advanced') authSelect.disabled = true;
						row(authentication);
						row(profileField('User', 'user'));
						if (authMode !== 'no-auth') {
							const save = makeField('Save', preserveDrafts && pendingPolicy !== undefined ? pendingPolicy :
								state.selected.passwordPolicy, value => { pendingPolicy = value; }, 'text',
								state.passwordPolicies.map(policy => ({ value: policy.id,
									label: policy.id === 'forSession' ? 'For session' :
										policy.id === 'untilRestart' ? 'Until restart' :
										policy.id === 'forever' ? 'Forever' : 'Never', disabled: !policy.enabled })));
							row(profileField('Password', 'password', 'password'), save);
						}
						if (connectionType !== 'url-only') row(profileField('Database', 'database'));
						if (connectionType !== 'unix-socket') {
							const url = makeField('URL', String(profile.jdbcUrl || ''), value => { pendingPatch.jdbcUrl = value; });
							if (providerId === 'mysql-family') {
								const control = url.children[1] as HTMLInputElement | undefined; if (control) control.disabled = true;
							}
							row(url);
							const override = this.element('p', 'rb-datasources-note');
							override.textContent = providerId === 'mysql-family' ?
								'Choose the verified MySQL or MariaDB driver to use a JDBC URL.' :
								connectionType === 'default' ? 'Overrides settings above' :
								'URL only accepts one host and port, with an optional database and no URL options.';
							general.append(override);
						}
						if (provider === 'MariaDB') {
							const driverNote = this.element('p', 'rb-datasources-note');
							driverNote.textContent = 'Rocketbrain uses its bundled MySQL-compatible driver; no JDBC download is required.';
							general.append(driverNote);
						}
						fields.append(general);
					}
				} else if (state.tab === 'Options') {
					if (sqlite || duckdb) {
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = duckdb ? 'This DuckDB file uses a bounded read-only CLI session; additional options are unavailable.' :
							'SQLite file options beyond the read-only local snapshot are unavailable.';
						fields.append(note);
					} else if (oracle) {
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = 'Additional Oracle driver properties and session options are unavailable.';
						fields.append(note);
						} else if (postgreSql || sqlServer || h2 || hsqldb || derby || cockroach || firebird || customJdbc) {
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = customJdbc ?
							'This JDBC data source is read-only. Additional connection options are not configured here yet.' :
							'This data source uses an independently approved JDBC driver. Group, color, and additional driver properties are not stored yet.';
						fields.append(note);
					} else {
						const connectionSettings = this.element('div', 'rb-datasources-general');
						const heading = this.element('h3', 'rb-datasources-heading');
						heading.textContent = 'Connection settings';
						connectionSettings.append(heading);
						const selectedMode = String(preserveDrafts && Object.hasOwn(pendingPatch, 'sessionControl') ?
							pendingPatch.sessionControl : profile.sessionControl || 'legacy');
						const mode = makeField('Session control', selectedMode,
							value => { pendingPatch.sessionControl = value; }, 'text', [
								{ value: 'legacy', label: 'Existing distribution', disabled: true },
								{ value: 'single-shared', label: 'Single shared session' },
								{ value: 'shared-introspection', label: 'Two sessions: shared and introspection' },
								{ value: 'dedicated', label: 'Dedicated sessions' }
							]);
						connectionSettings.append(mode);
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = 'Changing this setting for a connected data source asks whether to keep or disconnect its current sessions.';
						connectionSettings.append(note);
						fields.append(connectionSettings);
						field('Group', 'group');
						fields.append(makeField('Color', String(profile.color || 'none'), value => { pendingPatch.color = value; }, 'text',
							['none', 'red', 'orange', 'yellow', 'green', 'blue', 'purple'].map(value => ({ value, label: value }))));
					}
				} else if (state.tab === 'SSH/SSL') {
					if (sqlite || duckdb) {
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = duckdb ? 'This local DuckDB file does not use a network tunnel or TLS.' :
							'This local SQLite file does not use a network tunnel or TLS.';
						fields.append(note);
						} else if (sqlServer || oracle || h2 || hsqldb || derby || firebird || customJdbc) {
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = customJdbc ? 'SSH and TLS settings for this JDBC source are unavailable here.' :
								h2 ? 'H2 remote connections are currently limited to loopback TCP. SSH and TLS configuration are unavailable.' :
								hsqldb ? 'HSQLDB SSH and TLS settings are unavailable in this connection route.' : derby ?
								'Apache Derby SSH and TLS settings are unavailable in this connection route.' : sqlServer ?
							'Microsoft JDBC encryption and server certificate verification are required. Custom trust stores and SSH tunnels are unavailable here.' :
								firebird ? 'Firebird SSH and TLS settings are unavailable in this connection route.' :
								'Oracle SSH and SSL connection settings are unavailable.';
						fields.append(note);
						} else if (cockroach) {
							fields.append(makeField('TLS', String(profile.tlsMode || 'loopback'), value => {
								pendingPatch.tlsMode = value; void flush();
							}, 'text', [{ value: 'loopback', label: 'Loopback only, no TLS' },
							{ value: 'verify-full', label: 'Verify certificate and hostname' }]));
						if (profile.tlsMode === 'verify-full') field('Root CA file', 'ca');
						const note = this.element('p', 'rb-datasources-note');
							note.textContent = 'External CockroachDB clusters require verified TLS and a local root CA. SSH tunnels, client certificates and Serverless cluster options are unavailable.';
						fields.append(note);
						} else if (postgreSql) {
						fields.append(makeField('TLS', String(profile.postgresqlTls || 'loopback'), value => {
							pendingPatch.postgresqlTls = value; void flush();
						}, 'text', [{ value: 'loopback', label: 'Loopback only, no TLS' },
							{ value: 'verify-full', label: 'Verify certificate and hostname' }]));
						if (profile.postgresqlTls === 'verify-full') field('Root CA file', 'ca');
						const note = this.element('p', 'rb-datasources-note');
							note.textContent = 'Non-loopback PostgreSQL connections require a local CA file and verified TLS. SSH tunnel settings are unavailable here.';
						fields.append(note);
					} else {
					const tls = profile.tls as Record<string, unknown> | undefined;
					fields.append(makeField('TLS', String(tls?.mode || 'disabled'), value => {
						pendingPatch.tls = value === 'verify' ? { mode: 'verify', serverName: String(tls?.serverName || '') } : { mode: 'disabled' };
						void flush();
					}, 'text', [{ value: 'disabled', label: 'Disabled' }, { value: 'verify', label: 'Verify server' }]));
					if (tls?.mode === 'verify') fields.append(makeField('Certificate DNS name', String(tls.serverName || ''),
						value => { pendingPatch.tls = { ...tls, serverName: value }; }));
					const note = this.element('p', 'rb-datasources-note');
					note.textContent = 'Additional SSH and certificate settings require further integration.'; fields.append(note);
					}
				} else if (state.tab === 'Schemas') {
					const mysqlSchema = state.selected.engine === 'mysql' || state.selected.engine === 'mariadb';
						if (!sqlite && !duckdb && !sqlServer && !oracle && !h2 && !hsqldb && !derby && !cockroach && !firebird && !customJdbc && !mysqlSchema) field('Database', 'database');
						if (postgreSql || cockroach) field('Schema', 'schema');
					if (mysqlSchema) {
						const schema = state.schemaSelection;
						if (schema?.available && schema.sourceId === state.selectedId) {
							const summary = this.element('p', 'rb-datasources-schema-summary');
							summary.textContent = `${schema.selected.length} of ${schema.names.length}${schema.truncated ? '+' : ''} shown`;
							fields.append(summary);
							const list = this.element('div', 'rb-datasources-schema-list');
							list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Schemas to introspect');
							for (const name of schema.names) {
								const row = this.element('label', 'rb-datasources-schema-row');
								const input = this.element('input', '') as HTMLInputElement;
								input.type = 'checkbox'; input.checked = schema.selected.includes(name);
								input.disabled = state.restricted || busy;
								input.setAttribute('aria-label', `Introspect schema ${name}`);
								input.addEventListener('change', () => { void command('schemaSelect', { name, checked: input.checked }); });
								const caption = this.element('span', ''); caption.textContent = name;
								row.append(input, caption); list.append(row);
							}
							fields.append(list);
							if (schema.truncated) {
								const limit = this.element('p', 'rb-datasources-note');
								limit.textContent = 'More visible schemas are available in Database Explorer. Load them there before selecting them here.';
								fields.append(limit);
							}
						} else {
							const note = this.element('p', 'rb-datasources-note');
							note.textContent = schema?.note || 'Connect this saved data source before choosing schemas.';
							fields.append(note);
						}
						} else {
					const note = this.element('p', 'rb-datasources-note');
					note.textContent = customJdbc ? 'The JDBC Explorer shows schemas reported by the approved driver; schema selection is unavailable here.' :
								h2 ? 'The H2 Explorer shows observed ordinary tables; schema selection is unavailable.' :
								hsqldb ? 'The HSQLDB Explorer shows observed ordinary tables and columns; schema selection is unavailable.' :
								derby ? 'The Derby Explorer shows observed objects and columns; schema selection is unavailable.' :
								cockroach ? 'This CockroachDB route observes one selected schema; multi-schema selection is unavailable.' :
								firebird ? 'This Firebird Basic route shows JDBC metadata objects; schema selection is unavailable.' :
						oracle ? 'Oracle schema selection is unavailable; the connected Explorer lists returned objects.' :
							duckdb ? 'The bounded DuckDB query session reads observed local schemas.' :
							sqlite ? 'Only the main schema of this local SQLite snapshot is available.' :
							sqlServer ? 'The selected SQL Server database is set on General. Additional schema selection is unavailable.' :
						postgreSql ? 'The approved PostgreSQL profile uses this one schema.' :
						'Additional schema selection is not available in this dialog yet.'; fields.append(note);
						}
				} else {
					if (sqlite || duckdb) {
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = duckdb ? 'Choose an already installed DuckDB CLI on General. Driver downloads are unavailable.' :
							'Driver downloads and additional SQLite connection properties are unavailable.';
						fields.append(note);
					} else if (oracle) {
						field('Driver JAR', 'jar');
						const browse = makeButton('Choose local JAR...', () => { void (async () => {
							if (!await flush()) return;
							const picked = await this.commands.executeCommand<string>('rocketbrain.connections.oraclePickDriverJar');
							if (picked) { pendingPatch.jar = picked; await flush(); }
						})(); });
						browse.disabled = state.restricted || busy;
						fields.append(browse);
						const note = this.element('p', 'rb-datasources-note');
							note.textContent = 'Test and Apply inspect and request approval for the exact local Oracle JDBC JAR. No driver is downloaded automatically.';
						fields.append(note);
					} else if (customJdbc) {
						const note = this.element('p', 'rb-datasources-note');
						note.textContent = 'Driver files and class are managed in the Drivers section. Additional source properties are unavailable.';
						fields.append(note);
						} else if (postgreSql || sqlServer || h2 || hsqldb || derby || cockroach || firebird) {
						const created = state.dataSources.find(row => row.id === state?.selectedId)?.created === true;
						if (created) field('Driver JAR', 'jar');
						else {
							const jar = this.element('p', 'rb-datasources-note');
							jar.textContent = 'Approved driver JAR: ' + String(profile.jar || 'unavailable');
							fields.append(jar);
						}
						const browse = makeButton('Choose local JAR...', () => { void (async () => {
							if (!await flush()) return;
							const picked = await this.commands.executeCommand<string>(firebird ?
								'rocketbrain.connections.firebirdPickDriverJar' : h2 ?
								'rocketbrain.connections.h2PickDriverJar' : hsqldb ?
								'rocketbrain.connections.hsqldbPickDriverJar' : derby ?
								'rocketbrain.connections.derbyPickDriverJar' : sqlServer ?
								'rocketbrain.connections.sqlServerPickDriverJar' : 'rocketbrain.jdbc.dialogPickDriverJar');
							if (picked) { pendingPatch.jar = picked; await flush(); }
						})(); });
						browse.disabled = state.restricted || busy || !created;
						fields.append(browse);
						const note = this.element('p', 'rb-datasources-note');
							note.textContent = h2 ?
								'Test and Apply review the exact local H2 JDBC JAR and require approval. Driver downloads are unavailable.' : hsqldb ?
								'Test and Apply review the exact local HSQLDB JDBC JAR and require approval. Driver downloads are unavailable.' : derby ?
								'Test and Apply review derbytools.jar and the required adjacent Derby JARs by exact hash.' : firebird ?
								'Test and Apply review the exact local Jaybird JAR. No driver is downloaded automatically.' : cockroach ?
								'Test and Apply review the exact local PostgreSQL JDBC JAR for CockroachDB. Driver downloads are unavailable.' : sqlServer ?
								'Test and Apply review the exact local Microsoft JDBC driver JAR and require approval. Existing profiles keep their approved JAR.' :
								'Test and Apply review the exact local driver JAR and require approval. Existing profiles keep their approved JAR; use Driver Versions to change it.';
						fields.append(note);
					} else {
					const note = this.element('p', 'rb-datasources-note');
					note.textContent = 'Driver file management and advanced connection properties are not available in this dialog yet.';
					fields.append(note);
					}
				}
				content.append(fields);
			} else {
				const empty = this.element('p', 'rb-datasources-note');
				empty.textContent = 'Select or add a data source.'; content.append(empty);
			}
			const problems = [state.problem, ...(state.selected?.problems || []),
				state.selectedDriver?.test?.problem].filter(Boolean) as { kind: string; message: string }[];
			const problemPane = this.element('div', 'rb-datasources-problems');
			problemPane.setAttribute('aria-label', 'Problems');
			const problemTitle = this.element('strong', ''); problemTitle.textContent = 'Problems'; problemPane.append(problemTitle);
			for (const item of problems) { const row = this.element('p', ''); row.textContent = item.message; problemPane.append(row); }
			if (state.lastApply?.partial) {
				const row = this.element('p', ''); row.textContent =
					`${state.lastApply.applied} of ${state.lastApply.attempted} changes were applied. Review the remaining changes.`;
				problemPane.append(row);
			}
			if (!problems.length && !state.lastApply?.partial) {
				const empty = this.element('p', 'rb-datasources-problems-empty');
				empty.textContent = 'No problems'; problemPane.append(empty);
			}
			sidebar.append(problemPane);
			status.textContent = localError || state.problem?.message || state.selected?.problems[0]?.message ||
				state.selectedDriver?.test?.problem?.message ||
				(state.selectedDriver?.test?.ok ? 'Verified JDBC connection' : '') ||
				(state.selected?.test?.ok ? `Verified ${state.selected.test.database || ''} · ${state.selected.test.serverVersion || ''}` :
					state.restricted ? 'Trust this project before managing data sources.' : '');
			status.classList.toggle('rb-datasources-error', Boolean(localError || state.problem ||
				state.selected?.problems.length || state.selectedDriver?.test?.problem));
			const canReviewTrust = state.restricted && (state.section === 'Drivers' ?
				Boolean(state.selectedDriver) : Boolean(state.selected));
			testAction.append(makeButton('Test Connection', () => {
				void act(state?.section === 'Drivers' ? 'driverTest' : 'test');
			}, false, !state.actions.test && !canReviewTrust || busy));
			actions.append(makeButton('OK', () => { void act('ok'); }, true, !state.actions.ok || busy));
			const pendingChanges = state.dataSources.some(row => row.dirty) ||
				Boolean(state.pendingRemovals?.length) || state.customDrivers?.some(row => row.dirty) || state.actions.apply;
			const closeLabel = state.appliedChanges > 0 && !pendingChanges ? 'Close' : 'Cancel';
			actions.append(makeButton(closeLabel, () => { void cancel(); }, false, !state.actions.cancel || busy));
			actions.append(makeButton('Apply', () => { void act('apply'); }, false, !state.actions.apply || busy));
			if (preserveDrafts && (Object.keys(pendingPatch).length || Object.keys(pendingDriverPatch).length ||
				pendingPolicy !== undefined)) markPending();
		};
		closeButton.addEventListener('click', () => { void cancel(); });
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); void cancel(); }
			else if (event.altKey && event.key === 'Insert' && !event.ctrlKey && !event.shiftKey) {
				event.preventDefault(); event.stopPropagation();
				dialogAddButton?.click();
			}
			else if ((event.key === 'Delete' && !event.altKey && !event.ctrlKey && !event.shiftKey ||
				event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'd') &&
				(event.target as HTMLElement | null)?.classList?.contains('rb-datasources-list-item')) {
				event.preventDefault(); event.stopPropagation();
				if (event.ctrlKey) dialogDuplicateButton?.click(); else dialogRemoveButton?.click();
			}
			else if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'b' &&
				(event.target as HTMLElement | null)?.classList?.contains('rb-datasources-list-item') &&
				state?.section === 'Data Sources' && !dialogGoToDriverButton?.disabled) {
				event.preventDefault(); event.stopPropagation(); dialogGoToDriverButton?.click();
			}
			else if (event.key === 'Tab') {
				const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')];
				const first = focusable[0], last = focusable.at(-1);
				if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
				else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
			}
		});
		render();
		void auxiliary.whenStylesHaveLoaded.then(() => {
			if (closed) return;
			auxiliary.window.focus();
			const focus = () => sidebar.querySelector<HTMLElement>('.rb-datasources-list-item')?.focus() || closeButton.focus();
			if (document.defaultView?.requestAnimationFrame) document.defaultView.requestAnimationFrame(focus);
			else focus();
		});
	}

	private createTestDialog(request: { session: string; sourceClass: string; sourcePackage: string;
		className: string; destinationPackage: string; library: string; libraries: string[];
		methods: { id: string; label: string }[] }):
		Promise<{ status: 'created'; target: string } | { status: 'cancelled' }> {
		if (this.closeDialog || this.disposed) throw new Error('Finish the current dialog before creating a test.');
		if (!request || typeof request.session !== 'string' || !/^[a-f0-9-]{36}$/i.test(request.session) ||
			!Array.isArray(request.libraries) || request.libraries.length < 1 || request.libraries.length > 2 ||
			request.libraries.some(library => !['JUnit 5', 'TestNG'].includes(library)) ||
			new Set(request.libraries).size !== request.libraries.length ||
			!request.libraries.includes(request.library) ||
			typeof request.sourceClass !== 'string' || request.sourceClass.length > 128 ||
			typeof request.className !== 'string' || request.className.length > 128 ||
			typeof request.destinationPackage !== 'string' || request.destinationPackage.length > 255 ||
			!Array.isArray(request.methods) || request.methods.length < 1 || request.methods.length > 40 ||
			request.methods.some(method => typeof method.id !== 'string' || typeof method.label !== 'string' ||
				method.id.length > 128 || method.label.length > 128) ||
			new Set(request.methods.map(method => method.id)).size !== request.methods.length) {
			throw new Error('Create Test requires an inspected Java class and method list.');
		}
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-create-test-backdrop');
		const dialog = this.element('div', 'rb-create-test-dialog');
		dialog.setAttribute('role', 'dialog');
		dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Create Test');
		const title = this.element('h2', 'rb-create-test-title'); title.textContent = 'Create Test';
		const body = this.element('div', 'rb-create-test-body');
		const library = this.element('label', 'rb-create-test-row');
		const libraryLabel = this.element('span', ''); libraryLabel.textContent = 'Testing library';
		const librarySelect = this.element('select', 'rb-create-test-library') as HTMLSelectElement;
		librarySelect.setAttribute('aria-label', 'Testing library');
		for (const name of request.libraries) {
			const option = this.element('option', '') as HTMLOptionElement;
			option.value = name; option.textContent = name; librarySelect.append(option);
		}
		librarySelect.value = request.library;
		library.append(libraryLabel, librarySelect);
		const makeField = (caption: string, value: string) => {
			const label = this.element('label', 'rb-create-test-field');
			const text = this.element('span', ''); text.textContent = caption;
			const input = this.element('input', ''); input.type = 'text'; input.value = value;
			label.append(text, input);
			return { label, input };
		};
		const classField = makeField('Class name', request.className);
		const packageField = makeField('Destination package', request.destinationPackage);
		const fixture = this.element('div', 'rb-create-test-fixtures');
		const makeCheck = (caption: string, checked: boolean) => {
			const label = this.element('label', 'rb-create-test-choice');
			const input = this.element('input', ''); input.type = 'checkbox'; input.checked = checked;
			const text = this.element('span', ''); text.textContent = caption;
			label.append(input, text);
			return { label, input };
		};
		const setUp = makeCheck('setUp', false), tearDown = makeCheck('tearDown', false);
		fixture.append(setUp.label, tearDown.label);
		const methodTitle = this.element('div', 'rb-create-test-caption'); methodTitle.textContent = 'Generate test methods';
		const methodList = this.element('div', 'rb-create-test-methods');
		methodList.setAttribute('role', 'group'); methodList.setAttribute('aria-label', 'Methods to test');
		const methods = request.methods.map(method => ({ id: method.id, ...makeCheck(method.label, true) }));
		methods.forEach(method => methodList.append(method.label));
		const previewTitle = this.element('div', 'rb-create-test-caption'); previewTitle.textContent = 'Preview';
		const target = this.element('div', 'rb-create-test-target');
		const preview = this.element('pre', 'rb-create-test-preview');
		body.append(library, classField.label, packageField.label, fixture, methodTitle, methodList,
			previewTitle, target, preview);
		const footer = this.element('div', 'rb-create-test-footer');
		const status = this.element('span', 'rb-create-test-status'); status.setAttribute('role', 'status');
		const create = this.element('button', 'rb-clone-button rb-clone-primary'); create.type = 'button'; create.textContent = 'OK';
		const cancel = this.element('button', 'rb-clone-button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
		footer.append(status, create, cancel); dialog.append(title, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		return new Promise(resolve => {
			let done = false, busy = false, generation = 0, previewValid = false;
			const selection = () => ({
				className: classField.input.value, destinationPackage: packageField.input.value,
				library: librarySelect.value,
				setUp: setUp.input.checked, tearDown: tearDown.input.checked,
				methods: methods.filter(method => method.input.checked).map(method => method.id)
			});
			const finish = (result: { status: 'created'; target: string } | { status: 'cancelled' }) => {
				if (done) return;
				done = true;
				this.closeDialog = undefined; backdrop.remove(); previous?.focus?.(); resolve(result);
			};
			const abandon = () => {
				if (busy || done) return;
				void this.commands.executeCommand('rocketbrain.java.createTest.cancel', { session: request.session }).then(undefined, () => {});
				finish({ status: 'cancelled' });
			};
			this.closeDialog = abandon;
			const updatePreview = async () => {
				const current = ++generation;
				previewValid = false; create.disabled = true; status.textContent = '';
				try {
					const result = await this.commands.executeCommand<{ content: string; target: string }>(
						'rocketbrain.java.createTest.preview', { session: request.session, selection: selection() });
					if (done || current !== generation) return;
					if (!result || typeof result.content !== 'string' || typeof result.target !== 'string')
						throw new Error('The test preview is unavailable.');
					target.textContent = result.target; preview.textContent = result.content;
					previewValid = true; create.disabled = false;
				} catch (error) {
					if (done || current !== generation) return;
					target.textContent = ''; preview.textContent = '';
					status.textContent = error instanceof Error ? error.message : String(error);
				}
			};
			[librarySelect, classField.input, packageField.input, setUp.input, tearDown.input,
				...methods.map(method => method.input)].forEach(input => {
				input.addEventListener('input', () => { void updatePreview(); });
				input.addEventListener('change', () => { void updatePreview(); });
			});
			create.addEventListener('click', async () => {
				if (done || busy || !previewValid) return;
				busy = true; create.disabled = true; cancel.disabled = true; status.textContent = 'Creating test…';
				try {
					const result = await this.commands.executeCommand<{ target: string }>(
						'rocketbrain.java.createTest.apply', { session: request.session, selection: selection() });
					if (!result || typeof result.target !== 'string') throw new Error('The test was not created.');
					finish({ status: 'created', target: result.target });
				} catch (error) {
					status.textContent = error instanceof Error ? error.message : String(error);
				} finally {
					busy = false; cancel.disabled = false; create.disabled = !previewValid;
				}
			});
			cancel.addEventListener('click', abandon);
			dialog.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); abandon(); }
				if (event.key === 'Tab') {
					const focusable = [librarySelect, classField.input, packageField.input, setUp.input, tearDown.input,
						...methods.map(method => method.input), create, cancel];
					const first = focusable[0], last = focusable.at(-1);
					if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
					else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
				}
			});
			void updatePreview();
			document.defaultView?.requestAnimationFrame(() => classField.input.focus());
		});
	}

	private buildImportSettingsDialog(request: { path: string; model: 'maven' | 'gradle'; userSettings?: string;
		localRepository?: string;
		distribution?: string; gradleHome?: string; javaHome?: string; userHome?: string }): Promise<
		{ status: 'continue'; userSettings?: string; localRepository?: string; distribution?: string; gradleHome?: string; javaHome?: string; userHome?: string } |
		{ status: 'back' | 'cancelled' }> {
		if (!request || typeof request.path !== 'string' || request.path.length > 4096 ||
			!['maven', 'gradle'].includes(request.model) ||
			(isWindows ? !/^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+[\\/])/i.test(request.path) : !request.path.startsWith('/'))) {
			throw new Error('Review a local Maven or Gradle project before opening build import settings.');
		}
		if (this.closeDialog || this.disposed) throw new Error('Finish the current dialog before reviewing build import settings.');
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-project-model-backdrop');
		const dialog = this.element('div', 'rb-project-model-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', request.model === 'maven' ? 'Maven Settings' : 'Gradle Settings');
		const heading = this.element('div', 'rb-project-model-heading');
		const title = this.element('h2', 'rb-project-model-title');
		title.textContent = request.model === 'maven' ? 'Maven Settings' : 'Gradle Settings';
		heading.append(title);
		const body = this.element('div', 'rb-project-model-body');
		const projectName = request.path.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1) || 'Project';
		const description = this.element('p', 'rb-project-model-description');
		description.textContent = `${projectName} · Review settings before importing the project model.`;
		body.append(description);
		const addText = (labelText: string, value: string, detail: string) => {
			const row = this.element('label', 'rb-settings-field');
			const label = this.element('span', 'rb-settings-field-name'); label.textContent = labelText;
			const input = this.element('input', 'rb-settings-input'); input.type = 'text';
			input.value = value; input.setAttribute('aria-label', labelText);
			const note = this.element('small', 'rb-settings-field-description'); note.textContent = detail;
			row.append(label, input, note); body.append(row); return input;
		};
		let userSettings: HTMLInputElement | undefined;
		let localRepository: HTMLInputElement | undefined;
		let distribution: HTMLSelectElement | undefined;
		let gradleHome: HTMLInputElement | undefined;
		let javaHome: HTMLInputElement | undefined;
		let userHome: HTMLInputElement | undefined;
		if (request.model === 'maven') {
			userSettings = addText('User settings file', request.userSettings || '',
				'Optional absolute path to settings.xml. Leave blank for Maven defaults.');
			localRepository = addText('Local repository', request.localRepository || '',
				'Existing absolute directory for downloaded and cached Maven dependencies. Leave blank for Maven defaults.');
			const note = this.element('p', 'rb-project-model-description');
			note.textContent = 'JDT uses its embedded Maven runtime and the Java engine JDK. Maven home applies only to explicit build tasks.';
			body.append(note);
		} else {
			const row = this.element('label', 'rb-settings-field');
			const label = this.element('span', 'rb-settings-field-name'); label.textContent = 'Distribution';
			distribution = this.element('select', 'rb-clone-select');
			distribution.setAttribute('aria-label', 'Distribution');
			for (const [value, text] of [['wrapper', 'Wrapper properties'], ['local', 'Specified location']]) {
				const option = this.element('option', ''); option.value = value; option.textContent = text;
				distribution.append(option);
			}
			distribution.value = request.distribution === 'local' ? 'local' : 'wrapper';
			const note = this.element('small', 'rb-settings-field-description');
			note.textContent = 'The wrapper is used when the project provides it; JDT otherwise uses its available Gradle fallback.';
			row.append(label, distribution, note); body.append(row);
			gradleHome = addText('Gradle home', request.gradleHome || '',
				'Absolute path to a local Gradle distribution when Specified location is selected.');
			javaHome = addText('Gradle JVM', request.javaHome || '',
				'Absolute path to a JDK. Leave blank for automatic compatible JDK selection.');
			userHome = addText('Gradle user home', request.userHome || '',
				'Existing absolute directory for Gradle caches and configuration. Leave blank for GRADLE_USER_HOME or the Gradle default.');
			const sync = () => { gradleHome!.disabled = distribution!.value !== 'local'; };
			distribution.addEventListener('change', sync); sync();
		}
		const footer = this.element('div', 'rb-project-model-footer');
		const status = this.element('span', 'rb-project-model-status'); status.setAttribute('role', 'status');
		const actions = this.element('div', 'rb-project-model-actions');
		const back = this.element('button', 'rb-clone-button'); back.type = 'button'; back.textContent = 'Back';
		const cancel = this.element('button', 'rb-clone-button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
		const next = this.element('button', 'rb-clone-button rb-clone-primary'); next.type = 'button'; next.textContent = 'Continue';
		actions.append(back, cancel, next); footer.append(status, actions);
		dialog.append(heading, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		return new Promise(resolve => {
			let done = false;
			const finish = (result: { status: 'continue'; userSettings?: string; localRepository?: string; distribution?: string;
				gradleHome?: string; javaHome?: string; userHome?: string } | { status: 'back' | 'cancelled' }) => {
				if (done) return;
				done = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.(); resolve(result);
			};
			this.closeDialog = () => finish({ status: 'cancelled' });
			back.addEventListener('click', () => finish({ status: 'back' }));
			cancel.addEventListener('click', () => finish({ status: 'cancelled' }));
			next.addEventListener('click', () => finish(request.model === 'maven'
				? { status: 'continue', userSettings: userSettings!.value, localRepository: localRepository!.value }
				: { status: 'continue', distribution: distribution!.value,
					gradleHome: gradleHome!.value, javaHome: javaHome!.value, userHome: userHome!.value }));
			dialog.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish({ status: 'cancelled' }); }
				if (event.key === 'Enter' && document.activeElement !== back && document.activeElement !== cancel) {
					event.preventDefault(); next.click();
				}
				if (event.key === 'Tab') {
					const focusable = [...dialog.querySelectorAll<HTMLElement>('input:not(:disabled), select:not(:disabled), button:not(:disabled)')];
					const first = focusable[0], last = focusable.at(-1);
					if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
					else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
				}
			});
			(document.defaultView?.requestAnimationFrame || ((callback: FrameRequestCallback) => callback(0)))(
				() => (userSettings || distribution)?.focus());
		});
	}

	private projectModelDialog(request: { path: string; models: { file: string; model: string; label: string }[] }):
		Promise<{ status: 'selected'; file: string; model: string } | { status: 'cancelled' }> {
		const permitted = new Map([
			['pom.xml', 'maven'], ['build.gradle', 'gradle'], ['build.gradle.kts', 'gradle'], ['.project', 'eclipse']
		]);
		const models = request?.models;
		if (typeof request?.path !== 'string' || request.path.length > 4096 ||
			(isWindows ? !/^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+[\\/])/i.test(request.path) : !request.path.startsWith('/')) ||
			!Array.isArray(models) || models.length < 2 || models.length > 4 ||
			models.some(item => !item || permitted.get(item.file) !== item.model ||
				typeof item.label !== 'string' || !item.label || item.label.length > 80) ||
			new Set(models.map(item => item.file)).size !== models.length) {
			throw new Error('Choose reviewed local project configurations before opening the model dialog.');
		}
		if (this.closeDialog || this.disposed) throw new Error('Finish the current dialog before choosing a project model.');
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-project-model-backdrop');
		const dialog = this.element('div', 'rb-project-model-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Open or Import Project');
		const heading = this.element('div', 'rb-project-model-heading');
		const title = this.element('h2', 'rb-project-model-title'); title.textContent = 'Open or Import Project';
		heading.append(title);
		const body = this.element('div', 'rb-project-model-body');
		const projectName = request.path.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1) || 'Project';
		const description = this.element('p', 'rb-project-model-description');
		description.textContent = `Found ${models.length} project configurations in '${projectName}':`;
		const caption = this.element('div', 'rb-project-model-caption'); caption.textContent = 'Open as:';
		const choices = this.element('div', 'rb-project-model-choices');
		choices.setAttribute('role', 'radiogroup'); choices.setAttribute('aria-label', 'Open as');
		const radios = models.map((item, index) => {
			const label = this.element('label', 'rb-project-model-choice');
			const radio = this.element('input', '');
			radio.type = 'radio'; radio.name = 'rocketbrain-project-model'; radio.value = item.file;
			radio.checked = index === 0;
			const text = this.element('span', ''); text.textContent = item.label;
			label.append(radio, text); choices.append(label);
			return radio;
		});
		radios.forEach(radio => radio.addEventListener('change', () => {
			if (radio.checked) for (const other of radios) if (other !== radio) other.checked = false;
		}));
		body.append(description, caption, choices);
		const footer = this.element('div', 'rb-project-model-footer');
		const help = this.element('button', 'rb-project-model-help');
		help.type = 'button'; help.textContent = '?'; help.setAttribute('aria-label', 'Project model help');
		const status = this.element('span', 'rb-project-model-status'); status.setAttribute('role', 'status');
		const actions = this.element('div', 'rb-project-model-actions');
		const ok = this.element('button', 'rb-clone-button rb-clone-primary'); ok.type = 'button'; ok.textContent = 'OK';
		const cancel = this.element('button', 'rb-clone-button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
		actions.append(ok, cancel); footer.append(help, status, actions);
		dialog.append(heading, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		return new Promise(resolve => {
			let done = false;
			const finish = (result: { status: 'selected'; file: string; model: string } | { status: 'cancelled' }) => {
				if (done) return;
				done = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.(); resolve(result);
			};
			this.closeDialog = () => finish({ status: 'cancelled' });
			ok.addEventListener('click', () => {
				const index = Math.max(0, radios.findIndex(radio => radio.checked));
				finish({ status: 'selected', file: models[index].file, model: models[index].model });
			});
			cancel.addEventListener('click', () => finish({ status: 'cancelled' }));
			help.addEventListener('click', () => {
				status.textContent = 'Choose which project configuration to open.';
			});
			dialog.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish({ status: 'cancelled' }); }
				if (event.key === 'Enter' && document.activeElement !== help && document.activeElement !== cancel) {
					event.preventDefault(); ok.click();
				}
				if (event.key === 'Tab') {
					const focusable = [...radios, help, ok, cancel];
					const first = focusable[0], last = focusable.at(-1);
					if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
					else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
				}
			});
			document.defaultView?.requestAnimationFrame(() => ok.focus());
		});
	}

	private existingSourcesChoiceDialog(request: { path: string; models: { file: string; model: string; label: string }[] }):
		Promise<{ status: 'selected'; branch: 'external'; file: string; model: string } |
			{ status: 'selected'; branch: 'sources' } | { status: 'cancelled' }> {
		const permitted = new Map([
			['pom.xml', 'maven'], ['build.gradle', 'gradle'], ['build.gradle.kts', 'gradle'], ['.project', 'eclipse']
		]);
		if (typeof request?.path !== 'string' || request.path.length > 4096 ||
			(isWindows ? !/^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+[\\/])/i.test(request.path) : !request.path.startsWith('/')) ||
			!Array.isArray(request.models) || request.models.length > 4 ||
			request.models.some(item => !item || permitted.get(item.file) !== item.model ||
				typeof item.label !== 'string' || !item.label || item.label.length > 80) ||
			new Set(request.models.map(item => item.file)).size !== request.models.length) {
			throw new Error('Choose a reviewed local directory before selecting an import method.');
		}
		if (this.closeDialog || this.disposed) throw new Error('Finish the current dialog before importing another project.');
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-existing-sources-backdrop');
		const dialog = this.element('div', 'rb-existing-sources-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Project from Existing Sources');
		const title = this.element('h2', 'rb-existing-sources-title');
		title.textContent = 'Project from Existing Sources';
		const description = this.element('p', 'rb-existing-sources-description');
		const name = request.path.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1) || 'Project';
		description.textContent = `Choose how to import '${name}'.`;
		const choices = this.element('div', 'rb-existing-sources-choices');
		choices.setAttribute('role', 'group'); choices.setAttribute('aria-label', 'Import method');
		const makeRadio = (labelText: string, name: string) => {
			const label = this.element('label', 'rb-existing-sources-choice');
			const radio = this.element('input', ''); radio.type = 'radio'; radio.name = name;
			const text = this.element('span', ''); text.textContent = labelText;
			label.append(radio, text);
			return { label, radio };
		};
		const external = makeRadio('Import project from external model', 'rb-existing-sources-method');
		external.radio.disabled = request.models.length === 0;
		external.radio.checked = request.models.length > 0;
		const modelChoices = this.element('div', 'rb-existing-sources-models');
		const modelRadios = request.models.map((item, index) => {
			const choice = makeRadio(item.label, 'rb-existing-sources-model');
			choice.radio.value = item.file; choice.radio.checked = index === 0;
			choice.radio.addEventListener('change', () => {
				if (choice.radio.checked) { external.radio.checked = true; sources.radio.checked = false; }
			});
			modelChoices.append(choice.label);
			return choice.radio;
		});
		const sources = makeRadio('Create project from existing sources', 'rb-existing-sources-method');
		sources.radio.checked = !request.models.length;
		external.radio.addEventListener('change', () => { modelChoices.hidden = !external.radio.checked; });
		sources.radio.addEventListener('change', () => { modelChoices.hidden = sources.radio.checked; });
		modelChoices.hidden = !request.models.length;
		choices.append(external.label, modelChoices, sources.label);
		const actions = this.element('div', 'rb-existing-sources-actions');
		const next = this.element('button', 'rb-clone-button rb-clone-primary');
		next.type = 'button'; next.textContent = 'Next';
		const updatePrimaryLabel = () => {
			const selected = request.models[Math.max(0, modelRadios.findIndex(radio => radio.checked))];
			next.textContent = !sources.radio.checked && selected?.model !== 'eclipse' ? 'Create' : 'Next';
		};
		for (const radio of [external.radio, ...modelRadios, sources.radio]) {
			radio.addEventListener('change', updatePrimaryLabel);
		}
		updatePrimaryLabel();
		const cancel = this.element('button', 'rb-clone-button');
		cancel.type = 'button'; cancel.textContent = 'Cancel';
		actions.append(next, cancel);
		dialog.append(title, description, choices, actions);
		backdrop.append(dialog); this.root.append(backdrop);
		return new Promise(resolve => {
			let done = false;
			const finish = (result: { status: 'selected'; branch: 'external'; file: string; model: string } |
				{ status: 'selected'; branch: 'sources' } | { status: 'cancelled' }) => {
				if (done) return;
				done = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.(); resolve(result);
			};
			this.closeDialog = () => finish({ status: 'cancelled' });
			next.addEventListener('click', () => {
				if (sources.radio.checked) { finish({ status: 'selected', branch: 'sources' }); return; }
				const index = Math.max(0, modelRadios.findIndex(radio => radio.checked));
				const selected = request.models[index];
				if (selected) finish({ status: 'selected', branch: 'external', file: selected.file, model: selected.model });
			});
			cancel.addEventListener('click', () => finish({ status: 'cancelled' }));
			dialog.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish({ status: 'cancelled' }); }
				if (event.key === 'Enter' && document.activeElement !== cancel) { event.preventDefault(); next.click(); }
				if (event.key === 'Tab') {
					const focusable = [external.radio, ...modelRadios, sources.radio, next, cancel]
						.filter(item => !item.disabled && (!modelChoices.hidden || !modelRadios.includes(item)));
					const first = focusable[0], last = focusable.at(-1);
					if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
					else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
				}
			});
			document.defaultView?.requestAnimationFrame(() => (external.radio.disabled ? sources.radio : external.radio).focus());
		});
	}

	private existingSourcesConfigurationDialog(request: { path: string; name: string; sourceRoots: { relative: string; role: string; moduleRoot?: string }[];
		creation?: boolean; libraryCandidates?: { relative: string; size: number }[];
		sdkChoices?: { name: string; path: string }[];
		frameworkCandidates?: { id: 'spring'; label: 'Spring'; files: { relative: string;
			kind: 'spring-configuration-java' | 'spring-beans-xml'; sha256: string }[]; incomplete: boolean }[];
		frameworkScanIncomplete?: boolean; reviewId?: string; creationBlocker?: string }):
		Promise<{ status: 'selected'; name: string; location: string; format: 'directory' | 'file'; sourceRoots: string[];
			create?: boolean; libraries?: string[]; moduleName?: string; output?: string;
			modules?: { root: string; name: string; sourceRoots: string[]; output: string; dependsOn: string[] }[];
			sdk?: { name: string; path: string }; frameworks?: string[] } |
			{ status: 'back' | 'cancelled' }> {
		const physicalPath = typeof request?.path === 'string' && request.path.length <= 4096 &&
			(isWindows ? /^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+[\\/])/i.test(request.path) : request.path.startsWith('/'));
		const roots = request?.sourceRoots;
		const advanced = request.creation === true;
		const libraryCandidates = request.libraryCandidates || [];
		const sdkChoices = [...(request.sdkChoices || [])];
		const frameworkCandidates = request.frameworkCandidates || [];
		const frameworkScanIncomplete = request.frameworkScanIncomplete === true ||
			frameworkCandidates.some(candidate => candidate.incomplete === true);
		if (!physicalPath || typeof request.name !== 'string' || !request.name || request.name.length > 120 ||
			!Array.isArray(roots) || !roots.length || roots.length > 16 ||
			roots.some(item => !item || typeof item.relative !== 'string' || !item.relative || item.relative.length > 256 ||
				(item.relative !== '.' && (item.relative.startsWith('/') || /^[a-z]:/i.test(item.relative) ||
					item.relative.split(/[\\/]/).some(segment => segment === '.' || segment === '..'))) ||
				typeof item.role !== 'string' || item.role.length > 80 ||
				(item.moduleRoot !== undefined && (typeof item.moduleRoot !== 'string' ||
					item.moduleRoot.length > 256 || item.moduleRoot !== '.' &&
					(item.moduleRoot.startsWith('/') || /^[a-z]:/i.test(item.moduleRoot) ||
						item.moduleRoot.split(/[\\/]/).some(segment => !segment || segment === '.' || segment === '..'))))) ||
			new Set(roots.map(item => item.relative)).size !== roots.length ||
			(advanced && (!Array.isArray(libraryCandidates) || libraryCandidates.length > 32 ||
				libraryCandidates.some(item => !item || typeof item.relative !== 'string' ||
					item.relative.length > 256 || !Number.isSafeInteger(item.size) || item.size < 0) ||
				!Array.isArray(sdkChoices) || sdkChoices.length > 32 ||
				sdkChoices.some(item => !item || !/^JavaSE-(?:1\.8|\d{1,2})$/.test(item.name) ||
					typeof item.path !== 'string' || item.path.length > 4096) ||
				(request.frameworkScanIncomplete !== undefined && typeof request.frameworkScanIncomplete !== 'boolean') ||
				!Array.isArray(frameworkCandidates) || frameworkCandidates.length > 1 ||
				frameworkCandidates.some(item => item?.id !== 'spring' || item.label !== 'Spring' ||
					!Array.isArray(item.files) || !item.files.length || item.files.length > 16 ||
					typeof item.incomplete !== 'boolean' || item.files.some(file =>
						typeof file.relative !== 'string' || !file.relative || file.relative.length > 4096 ||
						/^(?:[a-z]:|[\\/])/.test(file.relative) ||
						file.relative.split(/[\\/]/).some(segment => !segment || segment === '.' || segment === '..') ||
						!['spring-configuration-java', 'spring-beans-xml'].includes(file.kind) ||
						!/^[a-f0-9]{64}$/.test(file.sha256)))))) {
			throw new Error('Choose reviewed project source folders before configuring the project.');
		}
		if (this.closeDialog || this.disposed) throw new Error('Finish the current dialog before importing another project.');
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-existing-sources-backdrop');
		const dialog = this.element('div', 'rb-existing-sources-dialog rb-existing-sources-config-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Project from Existing Sources');
		const title = this.element('h2', 'rb-existing-sources-title');
		title.textContent = 'Project from Existing Sources';
		const details = this.element('section', 'rb-existing-sources-config-page');
		details.setAttribute('aria-label', 'Project name and location');
		const fields = this.element('div', 'rb-existing-sources-fields');
		const makeField = (caption: string, value: string) => {
			const label = this.element('label', 'rb-existing-sources-field');
			const text = this.element('span', ''); text.textContent = caption;
			const input = this.element('input', ''); input.type = 'text'; input.value = value;
			input.setAttribute('aria-label', caption);
			label.append(text, input); fields.append(label);
			return input;
		};
		const name = makeField('Name', request.name);
		const location = makeField('Location', request.path);
		const formatLabel = this.element('label', 'rb-existing-sources-field');
		const formatCaption = this.element('span', ''); formatCaption.textContent = 'Format';
		const format = this.element('select', ''); format.setAttribute('aria-label', 'Format');
		for (const [value, caption] of [['directory', 'Directory-based'], ['file', 'File-based']]) {
			const option = this.element('option', ''); option.value = value; option.textContent = caption; format.append(option);
		}
		format.value = 'directory'; formatLabel.append(formatCaption, format); fields.append(formatLabel);
		const warning = this.element('p', 'rb-existing-sources-warning');
		warning.textContent = advanced && request.creationBlocker ? request.creationBlocker :
			'Existing project metadata is reviewed before project files are created.';
		details.append(fields, warning);
		const sources = this.element('section', 'rb-existing-sources-config-page');
		sources.setAttribute('aria-label', 'Source roots'); sources.hidden = true;
		const sourceHeading = this.element('p', 'rb-existing-sources-description');
		sourceHeading.textContent = 'Select directories containing source code.';
		const rootChoices = this.element('div', 'rb-existing-sources-root-choices');
		const checkboxes = roots.map(item => {
			const label = this.element('label', 'rb-existing-sources-choice');
			const input = this.element('input', ''); input.type = 'checkbox'; input.value = item.relative;
			input.checked = true; input.setAttribute('aria-label', item.relative);
			const text = this.element('span', ''); text.textContent = `${item.relative} · ${item.role}`;
			label.append(input, text); rootChoices.append(label);
			return input;
		});
		sources.append(sourceHeading, rootChoices);
		const libraries = this.element('section', 'rb-existing-sources-config-page');
		libraries.setAttribute('aria-label', 'Libraries'); libraries.hidden = true;
		const librariesHeading = this.element('p', 'rb-existing-sources-description');
		librariesHeading.textContent = libraryCandidates.length
			? 'Select local JAR libraries to add to the project.' : 'No local JAR libraries were detected.';
		const libraryChoices = this.element('div', 'rb-existing-sources-root-choices');
		const libraryCheckboxes = libraryCandidates.map(item => {
			const label = this.element('label', 'rb-existing-sources-choice');
			const input = this.element('input', ''); input.type = 'checkbox'; input.value = item.relative;
			input.setAttribute('aria-label', 'Library ' + item.relative);
			const text = this.element('span', ''); text.textContent = item.relative;
			label.append(input, text); libraryChoices.append(label);
			return input;
		});
		libraries.append(librariesHeading, libraryChoices);
		const modules = this.element('section', 'rb-existing-sources-config-page');
		modules.setAttribute('aria-label', 'Modules'); modules.hidden = true;
		const moduleHeading = this.element('p', 'rb-existing-sources-description');
		moduleHeading.textContent = 'Review the Java modules created from the selected source folders.';
		const modeLabel = (caption: string, value: string, checked: boolean) => {
			const label = this.element('label', 'rb-existing-sources-choice');
			const input = this.element('input', ''); input.type = 'radio';
			input.name = 'rb-existing-sources-module-mode'; input.value = value; input.checked = checked;
			const text = this.element('span', ''); text.textContent = caption;
			label.append(input, text); modules.append(label);
			return input;
		};
		modules.append(moduleHeading);
		const oneModule = modeLabel('Merge selected source folders into one module', 'one', true);
		const separateModules = modeLabel('Separate modules by source folder', 'separate', false);
		const moduleLabel = this.element('label', 'rb-existing-sources-field');
		const moduleCaption = this.element('span', ''); moduleCaption.textContent = 'Module name';
		const moduleName = this.element('input', ''); moduleName.type = 'text'; moduleName.value = request.name;
		moduleName.setAttribute('aria-label', 'Module name');
		moduleLabel.append(moduleCaption, moduleName); modules.append(moduleLabel);
		const outputLabel = this.element('label', 'rb-existing-sources-field');
		const outputCaption = this.element('span', ''); outputCaption.textContent = 'Output directory';
		const output = this.element('input', ''); output.type = 'text'; output.value = '.rocketbrain-out';
		output.setAttribute('aria-label', 'Module output directory');
		outputLabel.append(outputCaption, output); modules.append(outputLabel);
		const moduleRows = this.element('div', 'rb-existing-sources-root-choices');
		const groupRoots = [...new Set(roots.map(item => item.moduleRoot || '.'))].filter(item => item !== '.');
		const groupInputs = groupRoots.map(root => {
			const row = this.element('div', 'rb-existing-sources-fields');
			const moduleNameLabel = this.element('label', 'rb-existing-sources-field');
			const nameCaption = this.element('span', ''); nameCaption.textContent = root + ' · module name';
			const nameInput = this.element('input', ''); nameInput.type = 'text';
			nameInput.value = root.split(/[\\/]/).at(-1) || root;
			nameInput.setAttribute('aria-label', root + ' module name');
			moduleNameLabel.append(nameCaption, nameInput);
			const outputDirectoryLabel = this.element('label', 'rb-existing-sources-field');
			const outputDirectoryCaption = this.element('span', '');
			outputDirectoryCaption.textContent = root + ' · output directory';
			const outputInput = this.element('input', ''); outputInput.type = 'text';
			outputInput.value = '.rocketbrain-out';
			outputInput.setAttribute('aria-label', root + ' output directory');
			outputDirectoryLabel.append(outputDirectoryCaption, outputInput);
			const dependencyChoices = this.element('div', 'rb-existing-sources-dependencies');
			const dependencyCaption = this.element('span', ''); dependencyCaption.textContent = root + ' · depends on';
			dependencyChoices.append(dependencyCaption);
			const dependencyInputs = groupRoots.filter(candidate => candidate !== root).map(candidate => {
				const label = this.element('label', 'rb-existing-sources-choice');
				const input = this.element('input', ''); input.type = 'checkbox'; input.value = candidate;
				input.setAttribute('aria-label', root + ' depends on ' + candidate);
				const caption = this.element('span', ''); caption.textContent = candidate;
				label.append(input, caption); dependencyChoices.append(label);
				return { root: candidate, input, label, caption };
			});
			row.append(moduleNameLabel, outputDirectoryLabel, dependencyChoices); moduleRows.append(row);
			return { root, row, nameInput, outputInput, dependencyInputs };
		});
		moduleRows.hidden = true; modules.append(moduleRows);
		const selectedGroups = () => groupInputs.map(group => ({
			...group, sourceRoots: roots.filter((item, index) => checkboxes[index].checked &&
				(item.moduleRoot || '.') === group.root).map(item => item.relative)
		})).filter(group => group.sourceRoots.length);
		const syncModuleChoices = () => {
			const selected = checkboxes.map((input, index) => input.checked ? roots[index] : null).filter(Boolean);
			const splitAvailable = selected.length > 1 && selected.every(item => (item?.moduleRoot || '.') !== '.') &&
				selectedGroups().length > 1;
			separateModules.disabled = !splitAvailable;
			if (!splitAvailable) oneModule.checked = true;
			const split = splitAvailable && separateModules.checked;
			moduleLabel.hidden = split; outputLabel.hidden = split;
			moduleRows.hidden = !split;
			const active = new Set(selectedGroups().map(item => item.root));
			const names = new Map(groupInputs.map(group => [group.root, group.nameInput.value.trim() || group.root]));
			for (const group of groupInputs) {
				group.row.hidden = !split || !active.has(group.root);
				for (const dependency of group.dependencyInputs) {
					const name = names.get(dependency.root) || dependency.root;
					const display = name === dependency.root ? name : `${name} (${dependency.root})`;
					dependency.caption.textContent = display;
					dependency.input.setAttribute('aria-label', `${group.root} depends on ${display}`);
					dependency.label.hidden = !active.has(dependency.root);
					if (!active.has(dependency.root)) dependency.input.checked = false;
				}
			}
		};
		for (const group of groupInputs) group.nameInput.addEventListener('input', syncModuleChoices);
		oneModule.addEventListener('change', syncModuleChoices);
		separateModules.addEventListener('change', syncModuleChoices);
		const sdks = this.element('section', 'rb-existing-sources-config-page');
		sdks.setAttribute('aria-label', 'SDK'); sdks.hidden = true;
		const sdkHeading = this.element('p', 'rb-existing-sources-description');
		sdkHeading.textContent = sdkChoices.length ? 'Select the Java SDK for this project.' :
			'No configured Java SDK is available. Configure a JDK in Java Setup and return to this wizard.';
		const sdkSelect = this.element('select', ''); sdkSelect.setAttribute('aria-label', 'Project SDK');
		for (const [index, candidate] of sdkChoices.entries()) {
			const option = this.element('option', ''); option.value = String(index);
			option.textContent = `${candidate.name} · ${candidate.path}`; sdkSelect.append(option);
		}
		sdkSelect.value = sdkChoices.length ? '0' : '';
		const addSdk = this.element('button', 'rb-clone-button'); addSdk.type = 'button';
		addSdk.textContent = 'Add SDK…'; addSdk.disabled = !request.reviewId;
		sdks.append(sdkHeading, sdkSelect, addSdk);
		const frameworks = this.element('section', 'rb-existing-sources-config-page');
		frameworks.setAttribute('aria-label', 'Frameworks'); frameworks.hidden = true;
		const frameworksHeading = this.element('p', 'rb-existing-sources-description');
		frameworksHeading.textContent = frameworkCandidates.length
			? frameworkScanIncomplete
				? 'Spring configuration was detected in a limited scan. More configuration files may be outside the scanned range.'
				: 'Enable support for detected frameworks and review their configuration files.'
			: frameworkScanIncomplete
				? 'The framework scan was incomplete. No supported configuration was found in the files reviewed; inspect the remaining sources manually.'
				: 'No supported framework configuration was detected in this Java source project.';
		frameworks.append(frameworksHeading);
		const frameworkCheckboxes = frameworkCandidates.map(candidate => {
			const label = this.element('label', 'rb-existing-sources-choice');
			const input = this.element('input', ''); input.type = 'checkbox'; input.value = candidate.id;
			input.setAttribute('aria-label', 'Framework ' + candidate.label);
			const caption = this.element('span', ''); caption.textContent = candidate.label;
			label.append(input, caption); frameworks.append(label);
			return input;
		});
		const frameworkGrouping = this.element('div', 'rb-existing-sources-root-choices');
		const groupingInputs = (['Type', 'Directory'] as const).map((caption, index) => {
			const label = this.element('label', 'rb-existing-sources-choice');
			const input = this.element('input', ''); input.type = 'radio';
			input.name = 'rb-existing-sources-framework-group'; input.value = caption.toLowerCase();
			input.checked = index === 0; input.setAttribute('aria-label', 'Group configuration files by ' + caption);
			const text = this.element('span', ''); text.textContent = 'Group by ' + caption;
			label.append(input, text); frameworkGrouping.append(label);
			return input;
		});
		const frameworkFiles = this.element('div', 'rb-existing-sources-root-choices');
		frameworks.append(frameworkGrouping, frameworkFiles);
		const activeFrameworkFiles = () => frameworkCandidates.flatMap(candidate => candidate.files.filter(file =>
			file.kind === 'spring-beans-xml' || roots.some((item, index) => checkboxes[index].checked &&
				(item.relative === '.' || file.relative === item.relative || file.relative.startsWith(item.relative + '/')))));
		const renderFrameworkFiles = () => {
			frameworkFiles.replaceChildren();
			const files = activeFrameworkFiles();
			for (const [index, input] of frameworkCheckboxes.entries()) {
				input.disabled = !frameworkCandidates[index].files.some(file => files.includes(file)) ||
				separateModules.checked && !separateModules.disabled;
				if (input.disabled) input.checked = false;
			}
			if (!files.length) return;
			const byDirectory = groupingInputs[1].checked;
			const groups = new Map<string, string[]>();
			for (const file of files) {
				const group = byDirectory ? file.relative.split('/').slice(0, -1).join('/') || '.' :
					file.kind === 'spring-beans-xml' ? 'Spring XML' : 'Java configuration';
				groups.set(group, [...(groups.get(group) || []), file.relative]);
			}
			for (const [group, paths] of [...groups].sort((left, right) => left[0].localeCompare(right[0]))) {
				const heading = this.element('p', 'rb-existing-sources-description'); heading.textContent = group;
				frameworkFiles.append(heading);
				for (const relative of paths.sort()) {
					const item = this.element('p', 'rb-existing-sources-description'); item.textContent = relative;
					frameworkFiles.append(item);
				}
			}
		};
		for (const input of checkboxes) input.addEventListener('change', renderFrameworkFiles);
		for (const input of groupingInputs) input.addEventListener('change', renderFrameworkFiles);
		oneModule.addEventListener('change', renderFrameworkFiles);
		separateModules.addEventListener('change', renderFrameworkFiles);
		renderFrameworkFiles();
		const status = this.element('p', 'rb-existing-sources-error');
		status.setAttribute('role', 'alert'); status.hidden = true;
		const actions = this.element('div', 'rb-existing-sources-actions');
		const back = this.element('button', 'rb-clone-button'); back.type = 'button'; back.textContent = 'Back';
		const next = this.element('button', 'rb-clone-button rb-clone-primary'); next.type = 'button'; next.textContent = 'Next';
		const cancel = this.element('button', 'rb-clone-button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
		actions.append(back, next, cancel);
		dialog.append(title, details, sources, ...(advanced ? [libraries, modules, sdks, frameworks] : []),
			status, actions); backdrop.append(dialog); this.root.append(backdrop);
		return new Promise(resolve => {
			let done = false;
			addSdk.addEventListener('click', () => {
				if (done || !request.reviewId) return;
				void this.commands.executeCommand<{ name: string; path: string } | undefined>(
					'rocketbrain.java.existingSources.pickSdk', { reviewId: request.reviewId }).then(sdk => {
					if (!sdk || done) return;
					let index = sdkChoices.findIndex(item => item.name === sdk.name && item.path === sdk.path);
					if (index < 0) {
						index = sdkChoices.push(sdk) - 1;
						const option = this.element('option', ''); option.value = String(index);
						option.textContent = `${sdk.name} · ${sdk.path}`;
						sdkSelect.append(option);
					}
					sdkSelect.value = String(index);
					sdkHeading.textContent = 'Select the Java SDK for this project.';
					status.hidden = true;
				}).catch(error => {
					if (!done) { status.textContent = error instanceof Error ? error.message : String(error); status.hidden = false; }
				});
			});
			const pages = advanced ? [details, sources, libraries, modules, sdks, frameworks] : [details, sources];
			let currentPage = 0;
			const focusTargets = [name, checkboxes[0] || back, libraryCheckboxes[0] || back,
				moduleName, sdkSelect, frameworkCheckboxes[0] || next];
			const showPage = (index: number) => {
				currentPage = index;
				pages.forEach((page, position) => { page.hidden = position !== index; });
				if (advanced && index === 3) syncModuleChoices();
				if (advanced && index === 5) renderFrameworkFiles();
				next.textContent = advanced && index === pages.length - 1 ? 'Create' : 'Next';
				const focus = index === 3 && separateModules.checked && !separateModules.disabled
					? selectedGroups()[0]?.nameInput : focusTargets[index];
				focus?.focus();
			};
			const finish = (result: { status: 'selected'; name: string; location: string;
				format: 'directory' | 'file'; sourceRoots: string[]; create?: boolean;
				libraries?: string[]; moduleName?: string; output?: string;
				modules?: { root: string; name: string; sourceRoots: string[]; output: string; dependsOn: string[] }[];
				sdk?: { name: string; path: string };
				frameworks?: string[] } | { status: 'back' | 'cancelled' }) => {
				if (done) return;
				done = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.(); resolve(result);
			};
			this.closeDialog = () => finish({ status: 'cancelled' });
			const showError = (message: string) => { status.textContent = message; status.hidden = false; };
			const clearError = () => { status.textContent = ''; status.hidden = true; };
			back.addEventListener('click', () => {
				clearError();
				if (currentPage === 0) finish({ status: 'back' });
				else showPage(currentPage - 1);
			});
			next.addEventListener('click', () => {
				clearError();
				if (currentPage === pages.length - 1) {
					if (advanced && request.creationBlocker) { showError(request.creationBlocker); return; }
					finish({ status: 'selected', name: name.value, location: location.value,
						format: format.value === 'file' ? 'file' : 'directory',
						sourceRoots: checkboxes.filter(input => input.checked).map(input => input.value),
						...(advanced && { create: true,
							libraries: libraryCheckboxes.filter(input => input.checked).map(input => input.value),
							moduleName: moduleName.value,
							output: output.value,
							...(separateModules.checked && !separateModules.disabled && {
								modules: selectedGroups().map(group => ({ root: group.root,
									name: group.nameInput.value, sourceRoots: group.sourceRoots,
									output: group.outputInput.value,
									dependsOn: group.dependencyInputs.filter(item => item.input.checked).map(item => item.root) }))
							}),
							sdk: sdkChoices[Number(sdkSelect.value)],
							frameworks: frameworkCheckboxes.filter(input => input.checked && !input.disabled)
								.map(input => input.value) }) });
					return;
				}
				if (currentPage === 1 && advanced && !checkboxes.some(input => input.checked)) {
					showError('Select at least one source root.'); return;
				}
				if (currentPage === 3) {
					const names = separateModules.checked && !separateModules.disabled
						? selectedGroups().map(group => group.nameInput) : [moduleName];
					const outputs = separateModules.checked && !separateModules.disabled
						? selectedGroups().map(group => group.outputInput) : [output];
					const nameInvalid = names.find(input => !input.value.trim() || input.value.length > 120 ||
						/[<>:"/\\|?*\x00-\x1f]/.test(input.value) || /[. ]$/.test(input.value) ||
						/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(input.value));
					if (nameInvalid || new Set(names.map(input => input.value.toLowerCase())).size !== names.length) {
						showError('Choose a unique valid Java module name.'); (nameInvalid || names[0]).focus(); return;
					}
					const outputInvalid = outputs.find(input => !input.value || input.value.length > 256 ||
						/^(?:[a-z]:|[\\/])/.test(input.value) ||
						input.value.split(/[\\/]/).some(segment => !segment || segment === '.' ||
							segment === '..' || /[. ]$/.test(segment) ||
							['.git', '.rocketbrain', '.project', '.classpath'].includes(segment.toLowerCase()) ||
							segment.toLowerCase().startsWith('.rocketbrain-import-') ||
							/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(segment)));
					if (outputInvalid) {
						showError('Choose an output folder inside each module.'); outputInvalid.focus(); return;
					}
					if (separateModules.checked && !separateModules.disabled) {
						const selected = selectedGroups();
						const byRoot = new Map(selected.map(group => [group.root, group]));
						const visiting = new Set<string>(), visited = new Set<string>();
						const hasCycle = (root: string): boolean => {
							if (visiting.has(root)) return true;
							if (visited.has(root)) return false;
							visiting.add(root);
							for (const dependency of byRoot.get(root)?.dependencyInputs || []) {
								if (dependency.input.checked && hasCycle(dependency.root)) return true;
							}
							visiting.delete(root); visited.add(root);
							return false;
						};
						if (selected.some(group => hasCycle(group.root))) {
							showError('Module dependencies cannot form a cycle.'); return;
						}
					}
				}
				if (currentPage === 4 && !sdkChoices[Number(sdkSelect.value)]) {
					showError('Choose a configured Java SDK before creating.'); return;
				}
				if (currentPage !== 0) { showPage(currentPage + 1); return; }
				if (!name.value.trim() || name.value.trim().length > 120 || /[<>:"/\\|?*\x00-\x1f]/.test(name.value) ||
					/^\.+$/.test(name.value.trim()) || /[. ]$/.test(name.value) ||
					/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(name.value)) {
					showError('Enter a project name without path separators or reserved characters.'); name.focus(); return;
				}
				if (!location.value || location.value.length > 4096 ||
					(isWindows ? !/^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+[\\/])/i.test(location.value)
						: !location.value.startsWith('/'))) {
					showError('Choose an absolute project location.'); location.focus(); return;
				}
				if (moduleName.value === request.name) moduleName.value = name.value;
				showPage(1);
			});
			cancel.addEventListener('click', () => finish({ status: 'cancelled' }));
			dialog.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish({ status: 'cancelled' }); }
				if (event.key === 'Enter' && document.activeElement !== cancel && document.activeElement !== back) {
					event.preventDefault(); next.click();
				}
				if (event.key === 'Tab') {
					const focusable = [...(currentPage === 0 ? [name, location, format] :
						currentPage === 1 ? checkboxes : currentPage === 2 ? libraryCheckboxes :
						currentPage === 3 ? separateModules.checked && !separateModules.disabled
							? [oneModule, separateModules, ...selectedGroups().flatMap(group =>
								[group.nameInput, group.outputInput, ...group.dependencyInputs.filter(item =>
									!item.label.hidden).map(item => item.input)])] : [oneModule, separateModules, moduleName, output]
							: currentPage === 4 ? [sdkSelect, addSdk] : []),
						back, next, cancel];
					const first = focusable[0], last = focusable.at(-1);
					if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
					else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
				}
			});
			document.defaultView?.requestAnimationFrame(() => name.focus());
		});
	}

	private async projectTrustDialog(request: { path: string; verifyOnly?: boolean; purpose?: 'database' }): Promise<{ status: 'trusted' | 'safe-mode' | 'cancelled'; path: string }> {
		const raw = request?.path;
		if (typeof raw !== 'string' || raw.length < 4 || raw.length > 4096 ||
			(isWindows ? !/^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+[\\/])/i.test(raw) : !raw.startsWith('/'))) {
			throw new Error('Choose an absolute local project folder before reviewing trust.');
		}
		const target = URI.file(raw);
		const projectPath = target.fsPath.replace(/[\\/]+$/, '');
		const projectName = projectPath.split(/[\\/]/).at(-1) || 'Project';
		const parentPath = projectPath.slice(0, projectPath.length - projectName.length).replace(/[\\/]+$/, '') +
			(isWindows && /^[a-z]:$/i.test(projectPath.slice(0, projectPath.length - projectName.length).replace(/[\\/]+$/, '')) ? '\\' : '');
		const parentName = parentPath.split(/[\\/]/).filter(Boolean).at(-1) || parentPath;
		const current = await this.workspaceTrust.getUriTrustInfo(target);
		if (request.verifyOnly === true) return { status: current.trusted ? 'trusted' : 'safe-mode', path: projectPath };
		if (current.trusted) return { status: 'trusted', path: projectPath };
		const databaseConnection = request.purpose === 'database';
		if (this.closeDialog || this.disposed) throw new Error(databaseConnection
			? 'Finish the current dialog before connecting to a database.'
			: 'Finish the current dialog before opening a project.');

		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-project-trust-backdrop');
		const dialog = this.element('div', 'rb-project-trust-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		const headingText = databaseConnection ? "Trust Project '" + projectName + "' to Connect?" :
			"Trust and Open Project '" + projectName + "'?";
		dialog.setAttribute('aria-label', headingText);
		const heading = this.element('div', 'rb-project-trust-heading');
		const warning = this.element('span', 'rb-project-trust-warning');
		warning.textContent = '⚠'; warning.setAttribute('aria-hidden', 'true');
		const title = this.element('h2', 'rb-project-trust-title');
		title.textContent = headingText;
		heading.append(warning, title);
		const body = this.element('div', 'rb-project-trust-body');
		const explanation = this.element('p', 'rb-project-trust-description');
		explanation.textContent = databaseConnection
			? 'Database connection settings, driver files, or startup scripts can run code. Trust this project to connect, or stay in Safe Mode with database connections disabled.'
			: 'Projects can run build scripts and other code. Trust this folder to enable all IDE features, or preview it in Safe Mode.';
		body.append(explanation);
		const parentLabel = this.element('label', 'rb-project-trust-choice');
		const parentCheck = this.element('input', '');
		parentCheck.type = 'checkbox'; parentCheck.checked = false;
		const parentText = this.element('span', '');
		parentText.textContent = "Trust all projects in '" + parentName + "' folder";
		parentLabel.append(parentCheck, parentText); body.append(parentLabel);
		const defenderLabel = this.element('label', 'rb-project-trust-choice rb-project-trust-unavailable');
		const defenderCheck = this.element('input', '');
		defenderCheck.type = 'checkbox'; defenderCheck.checked = false; defenderCheck.disabled = true;
		const defenderText = this.element('span', '');
		defenderText.textContent = 'Add IDE and project folders to Microsoft Defender exclusions list';
		defenderLabel.append(defenderCheck, defenderText); body.append(defenderLabel);
		const defenderNote = this.element('p', 'rb-project-trust-note');
		defenderNote.textContent = 'Defender exclusion management is unavailable in this build.';
		body.append(defenderNote);
		const footer = this.element('div', 'rb-project-trust-footer');
		const help = this.element('button', 'rb-project-trust-help');
		help.type = 'button'; help.textContent = '?'; help.setAttribute('aria-label', 'Project trust help');
		const status = this.element('span', 'rb-project-trust-status');
		status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
		const actions = this.element('div', 'rb-project-trust-actions');
		const button = (label: string, primary = false) => {
			const item = this.element('button', 'rb-clone-button' + (primary ? ' rb-clone-primary' : ''));
			item.type = 'button'; item.textContent = label; return item;
		};
		const trustButton = button('Trust Project', true);
		const safeButton = button(databaseConnection ? 'Stay in Safe Mode' : 'Preview in Safe Mode');
		const cancelButton = button(databaseConnection ? 'Cancel' : "Don't Open");
		actions.append(trustButton, safeButton, cancelButton);
		footer.append(help, status, actions);
		dialog.append(heading, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		return new Promise(resolve => {
			let done = false, working = false;
			const finish = (result: 'trusted' | 'safe-mode' | 'cancelled') => {
				if (done) return;
				done = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
				resolve({ status: result, path: projectPath });
			};
			this.closeDialog = () => { if (!working) finish('cancelled'); };
			const choose = async (choice: 'trusted' | 'safe-mode') => {
				if (done || working) return;
				working = true; trustButton.disabled = safeButton.disabled = cancelButton.disabled = true;
				status.textContent = 'Checking project trust…';
				try {
					const trusted = choice === 'trusted';
					const scope = trusted && parentCheck.checked ? URI.file(parentPath) : target;
					await this.workspaceTrust.setUrisTrust([scope], trusted);
					const effective = await this.workspaceTrust.getUriTrustInfo(target);
					if (effective.trusted !== trusted) throw new Error(trusted
						? 'Project trust could not be confirmed.'
						: 'Safe Mode is unavailable because this folder is trusted through a parent location.');
					finish(choice);
				} catch (error) {
					if (done) return;
					status.textContent = error instanceof Error ? error.message : String(error);
				} finally {
					working = false; trustButton.disabled = safeButton.disabled = cancelButton.disabled = false;
				}
			};
			trustButton.addEventListener('click', () => { void choose('trusted'); });
			safeButton.addEventListener('click', () => { void choose('safe-mode'); });
			cancelButton.addEventListener('click', () => finish('cancelled'));
			help.addEventListener('click', () => {
				status.textContent = databaseConnection
					? 'Trust allows this project to connect to databases. Safe Mode keeps database connections disabled.'
					: 'Trust allows project code and build scripts to run. Safe Mode opens the folder without Java import.';
			});
			dialog.addEventListener('keydown', event => {
				if (event.key === 'Escape') {
					event.preventDefault(); event.stopPropagation();
					if (!working) finish('cancelled');
				} else if (event.key === 'Tab') {
					const focusable = [parentCheck, help, trustButton, safeButton, cancelButton];
					const first = focusable[0], last = focusable.at(-1);
					if (event.shiftKey && document.activeElement === first) {
						event.preventDefault(); last?.focus();
					} else if (!event.shiftKey && document.activeElement === last) {
						event.preventDefault(); first?.focus();
					}
				}
			});
			document.defaultView?.requestAnimationFrame(() => trustButton.focus());
		});
	}

	private openNewProject(): void {
		if (this.closeDialog || this.disposed) return;
		if (this.currentMode() === 'database') {
			void this.commands.executeCommand('rocketbrain.db.project.new').catch(error => this.notifications.error(error));
			return;
		}
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-new-project-dialog');
		dialog.setAttribute('role', 'dialog');
		dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'New Project');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title'); title.textContent = 'New Project';
		const closeButton = this.element('button', 'rb-clone-close');
		closeButton.type = 'button'; closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close');
		header.append(title, closeButton);
		const body = this.element('div', 'rb-clone-body');
		const categories = this.element('nav', 'rb-clone-tabs rb-new-project-categories');
		categories.setAttribute('aria-label', 'Project type');
		const content = this.element('div', 'rb-clone-content rb-new-project-content');
		body.append(categories, content);
		const footer = this.element('div', 'rb-clone-footer');
		const status = this.element('div', 'rb-clone-status');
		status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
		const actions = this.element('div', 'rb-clone-actions');
		footer.append(status, actions); dialog.append(header, body, footer);
		backdrop.append(dialog); this.root.append(backdrop);
		const state = {
			kind: 'java' as 'java' | 'kotlin' | 'empty',
			stage: 'form' as 'form' | 'creating' | 'trust' | 'windowChoice' | 'opening',
			name: 'untitled', parent: '', location: '', locationEdited: false,
			buildSystem: 'intellij' as 'intellij' | 'maven' | 'gradle',
			gradleDsl: 'kotlin' as 'kotlin' | 'groovy',
			jdkHome: '', detectedJdkHome: '',
			groupId: 'org.example', artifactId: 'untitled', artifactEdited: false,
			createGitRepository: false, addSampleCode: true,
			createdPath: '', pendingTrust: 'trust' as 'trust' | 'safeMode',
			busy: false, error: '', info: ''
		};
		const editedDefaults = new Set<string>();
		let closed = false;
		let pollTimer: number | undefined;
		const win = document.defaultView;
		const stopPolling = () => { if (pollTimer !== undefined) win?.clearTimeout(pollTimer); pollTimer = undefined; };
		const finish = () => {
			if (closed) return;
			if (state.stage === 'creating') void this.commands.executeCommand('rocketbrain.java.newProject.cancel');
			closed = true; stopPolling(); this.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
		};
		this.closeDialog = finish;
		const command = async (name: string, payload?: unknown): Promise<{
			status: string; code?: string; message?: string; location?: string; reviewId?: string;
			phase?: string; file?: string; files?: { path: string }[]
		}> => {
			try { return await this.commands.executeCommand(name, payload) ?? { status: 'failed', message: 'No result was returned.' }; }
			catch (error) { return { status: 'failed', message: error instanceof Error ? error.message : String(error) }; }
		};
		const setStatus = () => {
			status.classList.toggle('rb-clone-error', Boolean(state.error));
			status.textContent = state.error || state.info;
		};
		const projectLocation = (parent: string, name: string) => parent
			? parent.replace(/[\\/]+$/, '') + (parent.includes('\\') ? '\\' : '/') + name : '';
		const updateLocation = () => {
			if (!state.locationEdited && state.parent) state.location = projectLocation(state.parent, state.name);
		};
		const updateCreateButton = () => {
			const button = actions.querySelector<HTMLButtonElement>('.rb-clone-primary');
			if (button && state.stage === 'form') button.disabled = state.busy || !state.name.trim() ||
				!state.location.trim() || state.kind !== 'empty' && !state.jdkHome.trim();
		};
		const makeButton = (label: string, action: () => void, primary = false) => {
			const button = this.element('button', 'rb-clone-button' + (primary ? ' rb-clone-primary' : ''));
			button.type = 'button'; button.textContent = label; button.addEventListener('click', action); return button;
		};
		const makeInput = (label: string, value: string, update: (value: string) => void) => {
			const input = this.element('input', 'rb-clone-input');
			input.type = 'text'; input.value = value; input.setAttribute('aria-label', label);
			input.addEventListener('input', () => update(input.value)); return input;
		};
		const makeRow = (label: string, field: HTMLElement) => {
			const row = this.element('label', 'rb-new-project-row');
			const caption = this.element('span', 'rb-new-project-label'); caption.textContent = label;
			row.append(caption, field); return row;
		};
		const makeSelect = (label: string, value: string, values: { value: string; label: string }[], change: (value: string) => void) => {
			const select = this.element('select', 'rb-clone-select rb-new-project-select');
			select.setAttribute('aria-label', label);
			for (const entry of values) { const option = this.element('option', ''); option.value = entry.value; option.textContent = entry.label; select.append(option); }
			select.value = value; select.addEventListener('change', () => change(select.value)); return select;
		};
		const makeCheck = (label: string, checked: boolean, change: (checked: boolean) => void) => {
			const row = this.element('label', 'rb-new-project-check');
			const box = this.element('input', ''); box.type = 'checkbox'; box.checked = checked;
			box.addEventListener('change', () => change(box.checked));
			const caption = this.element('span', ''); caption.textContent = label;
			row.append(box, caption); return row;
		};
		const request = () => state.kind === 'empty'
			? { kind: 'empty', name: state.name.trim(), location: state.location.trim(),
				createGitRepository: state.createGitRepository }
			: { kind: 'language', language: state.kind, name: state.name.trim(), location: state.location.trim(),
				createGitRepository: state.createGitRepository, buildSystem: state.buildSystem,
				gradleDsl: state.gradleDsl, jdkHome: state.jdkHome.trim(),
				groupId: state.groupId.trim(), artifactId: state.artifactId.trim(),
				addSampleCode: state.addSampleCode };
		const pollStatus = async () => {
			if (closed || state.stage !== 'creating') return;
			const progress = await command('rocketbrain.java.newProject.status');
			if (closed || state.stage !== 'creating') return;
			if (progress.phase) {
				state.info = progress.phase === 'writing' && progress.file
					? `Creating ${progress.file}…` : progress.phase === 'git' ? 'Initializing Git repository…' : 'Creating project…';
				setStatus();
			}
			pollTimer = win?.setTimeout(() => { void pollStatus(); }, 500);
		};
		const cancelCreation = async () => {
			state.info = 'Cancelling project creation…'; setStatus();
			const result = await command('rocketbrain.java.newProject.cancel');
			if (result.status === 'failed') { state.error = result.message || 'Cancellation failed.'; setStatus(); }
		};
		const create = async () => {
			if (state.busy || !state.name.trim() || !state.location.trim() || state.kind !== 'empty' && !state.jdkHome.trim()) return;
			state.busy = true; state.error = ''; state.info = 'Reviewing project settings…';
			content.inert = true; updateCreateButton(); setStatus();
			const current = request();
			const review = await command('rocketbrain.java.newProject.review', current);
			if (closed) return;
			if (review.status !== 'ready' || !review.reviewId) {
				state.busy = false; content.inert = false; state.error = review.message || 'The project settings are invalid.';
				state.info = ''; updateCreateButton(); setStatus(); return;
			}
			state.stage = 'creating'; state.info = 'Creating project…'; render(); void pollStatus();
			const created = await command('rocketbrain.java.newProject.create', { request: current, reviewId: review.reviewId });
			stopPolling(); if (closed) return;
			state.busy = false;
			if (created.status === 'created' && created.location) {
				state.createdPath = created.location; state.stage = 'trust'; state.info = ''; state.error = '';
			} else {
				state.stage = 'form'; state.info = created.status === 'cancelled' ? 'Project creation cancelled.' : '';
				state.error = created.status === 'cancelled' ? '' : created.message || 'Project creation failed.';
			}
			render();
		};
		const openCreated = async (trust: 'trust' | 'safeMode', newWindow: boolean) => {
			state.stage = 'opening'; state.error = ''; state.info = 'Checking project trust…'; render();
			try {
				const expectedPath = URI.file(state.location);
				const createdPath = URI.file(state.createdPath);
				const normalize = (value: string) => {
					const trimmed = value.replace(/[\\/]+$/, ''); return isWindows ? trimmed.toLowerCase() : trimmed;
				};
				if (!state.createdPath || normalize(expectedPath.fsPath) !== normalize(createdPath.fsPath)) {
					throw new Error('The created location differs from the selected location.');
				}
				await this.workspaceTrust.setUrisTrust([createdPath], trust === 'trust');
				const effective = await this.workspaceTrust.getUriTrustInfo(createdPath);
				if (effective.trusted !== (trust === 'trust')) {
					throw new Error(trust === 'trust' ? 'Project trust could not be confirmed.' :
						'Safe Mode is unavailable because this folder is already trusted through a parent location.');
				}
			} catch (error) {
				if (closed) return;
				state.stage = 'trust'; state.error = error instanceof Error ? error.message : String(error);
				state.info = ''; render(); return;
			}
			state.info = 'Opening project…'; setStatus();
			const opened = await command('rocketbrain.java.newProject.open', {
				path: state.createdPath, openInNewWindow: newWindow, safeMode: trust === 'safeMode'
			});
			if (closed) return;
			if (['opening', 'imported', 'observed-sources', 'observed-in-parent'].includes(opened.status)) finish();
			else {
				state.stage = 'trust'; state.info = '';
				const nextStep: Record<string, string> = {
					'cancelled': 'Opening the project was cancelled. You can try again.',
					'not-discovered': 'The project opened, but the Java engine did not discover its source root. Review Java output.',
					'setup-needed': 'Finish Java Setup, then choose how to open the project again.',
					'trust-needed': 'The project is waiting for workspace trust. Review the trust choice and try again.',
					'engine-not-ready': 'The Java engine is not ready. Start it and try opening the project again.',
					'model-ambiguous': 'Choose a project model in the import review, then try again.',
					'descriptor-ambiguous': 'The project descriptor needs review before it can be opened.'
				};
				state.error = opened.message || nextStep[opened.status] ||
					'The project was created, but could not be opened. Try again.';
				render();
			}
		};
		const render = () => {
			categories.replaceChildren(); content.replaceChildren(); actions.replaceChildren(); content.inert = false;
			const followup = state.stage === 'trust' || state.stage === 'windowChoice' || state.stage === 'opening';
			dialog.classList.toggle('rb-clone-followup', followup);
			categories.hidden = followup || state.stage === 'creating';
			if (state.stage === 'creating') {
				const message = this.element('p', 'rb-clone-question'); message.textContent = 'Creating project…'; content.append(message);
				actions.append(makeButton('Cancel', () => { void cancelCreation(); }));
			} else if (state.stage === 'trust') {
				const message = this.element('p', 'rb-clone-question'); message.textContent = 'Trust this project?'; content.append(message);
				const chooseTrust = (trust: 'trust' | 'safeMode') => {
					if (Number(this.context.getContextKeyValue('workspaceFolderCount')) > 0) {
						state.pendingTrust = trust; state.stage = 'windowChoice'; render();
					} else void openCreated(trust, false);
				};
				actions.append(makeButton('Trust Project', () => chooseTrust('trust'), true),
					makeButton('Preview in Safe Mode', () => chooseTrust('safeMode')),
					makeButton("Don't Open", finish));
			} else if (state.stage === 'windowChoice') {
				const message = this.element('p', 'rb-clone-question'); message.textContent = 'Where would you like to open the new project?'; content.append(message);
				actions.append(makeButton('This Window', () => { void openCreated(state.pendingTrust, false); }, true),
					makeButton('New Window', () => { void openCreated(state.pendingTrust, true); }),
					makeButton('Cancel', () => { state.stage = 'trust'; render(); }));
			} else if (state.stage === 'opening') {
				const message = this.element('p', 'rb-clone-question'); message.textContent = 'Opening project…'; content.append(message);
			} else {
				for (const [kind, label] of [
					['java', 'Java'], ['kotlin', 'Kotlin'], ['empty', 'Empty Project']
				] as const) {
					const item = this.element('button', 'rb-clone-tab'); item.type = 'button';
					item.textContent = label; item.classList.toggle('rb-clone-tab-selected', state.kind === kind);
					item.setAttribute('aria-selected', String(state.kind === kind));
					item.addEventListener('click', () => { state.kind = kind; state.error = ''; render(); });
					categories.append(item);
				}
				const generator = this.element('div', 'rb-new-project-generator'); generator.textContent = 'Generators'; categories.append(generator);
				const spring = this.element('button', 'rb-clone-tab'); spring.type = 'button'; spring.textContent = 'Spring Boot';
				spring.addEventListener('click', () => { finish(); void this.commands.executeCommand('rocketbrain.spring.createProject'); });
				categories.append(spring);
				const name = makeInput('Name', state.name, value => {
					state.name = value;
					if (!state.artifactEdited) state.artifactId = value.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
					updateLocation();
					const location = content.querySelector<HTMLInputElement>('.rb-new-project-location'); if (location) location.value = state.location;
					updateCreateButton();
				});
				content.append(makeRow('Name:', name));
				const location = makeInput('Location', state.location, value => {
					state.location = value; state.locationEdited = true; editedDefaults.add('parent'); updateCreateButton();
				});
				location.classList.add('rb-new-project-location');
				const locationControl = this.element('div', 'rb-new-project-path');
				const pickLocation = makeButton('Browse', () => { void this.commands.executeCommand<string | undefined>(
					'rocketbrain.java.newProject.pickParent').then(parent => {
						if (!closed && parent) { state.parent = parent; state.locationEdited = false; editedDefaults.add('parent'); updateLocation(); location.value = state.location; updateCreateButton(); }
					}).catch(error => { state.error = String(error); setStatus(); }); });
				pickLocation.setAttribute('aria-label', 'Choose project location');
				locationControl.append(location, pickLocation); content.append(makeRow('Location:', locationControl));
				content.append(makeCheck('Create Git repository', state.createGitRepository,
					checked => { state.createGitRepository = checked; editedDefaults.add('createGitRepository'); }));
				if (state.kind !== 'empty') {
					content.append(makeRow('Build system:', makeSelect('Build system', state.buildSystem,
						[{ value: 'intellij', label: 'IntelliJ' }, { value: 'maven', label: 'Maven' },
							{ value: 'gradle', label: 'Gradle' }], value => {
							state.buildSystem = value as 'intellij' | 'maven' | 'gradle'; editedDefaults.add('buildSystem'); render();
						})));
					if (state.buildSystem === 'gradle') content.append(makeRow('Gradle DSL:', makeSelect('Gradle DSL', state.gradleDsl,
						[{ value: 'kotlin', label: 'Kotlin' }, { value: 'groovy', label: 'Groovy' }],
						value => { state.gradleDsl = value as 'kotlin' | 'groovy'; editedDefaults.add('gradleDsl'); })));
				const jdk = makeInput('JDK', state.jdkHome, value => { state.jdkHome = value; editedDefaults.add('jdkHome'); updateCreateButton(); });
					const jdkControl = this.element('div', 'rb-new-project-path');
					jdkControl.append(jdk, makeButton('Add JDK from Disk…', () => {
						void this.commands.executeCommand<string | undefined>('rocketbrain.java.newProject.pickJdk').then(chosen => {
							if (!closed && chosen) { state.jdkHome = chosen; editedDefaults.add('jdkHome'); jdk.value = chosen; updateCreateButton(); }
						}).catch(error => { state.error = String(error); setStatus(); });
					}));
					content.append(makeRow('JDK:', jdkControl));
					if (state.detectedJdkHome && state.detectedJdkHome !== state.jdkHome) {
						const useDetected = makeButton('Use detected JDK', () => { state.jdkHome = state.detectedJdkHome; editedDefaults.add('jdkHome'); jdk.value = state.jdkHome; updateCreateButton(); });
						useDetected.classList.add('rb-new-project-link'); content.append(useDetected);
					}
					const download = makeButton('Download JDK…', () => { finish(); void this.commands.executeCommand('rocketbrain.java.setup'); });
					download.classList.add('rb-new-project-link'); content.append(download);
					content.append(makeCheck('Add sample code', state.addSampleCode, checked => { state.addSampleCode = checked; editedDefaults.add('addSampleCode'); }));
					if (state.buildSystem !== 'intellij') {
						const advanced = this.element('details', 'rb-new-project-advanced');
						const summary = this.element('summary', ''); summary.textContent = 'Advanced Settings'; advanced.append(summary);
						advanced.append(makeRow('GroupId:', makeInput('GroupId', state.groupId,
							value => { state.groupId = value; editedDefaults.add('groupId'); })));
						advanced.append(makeRow('ArtifactId:', makeInput('ArtifactId', state.artifactId,
							value => { state.artifactId = value; state.artifactEdited = true; })));
						content.append(advanced);
					}
				}
				const createButton = makeButton('Create', () => { void create(); }, true);
				actions.append(createButton, makeButton('Cancel', finish));
				updateCreateButton();
			}
			setStatus();
		};
		closeButton.addEventListener('click', () => { if (state.stage === 'creating') void cancelCreation(); else finish(); });
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation();
				if (state.stage === 'creating') void cancelCreation(); else if (state.stage !== 'opening') finish();
			} else if (event.key === 'Tab') {
				const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), summary')];
				const first = focusable[0], last = focusable.at(-1);
				if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
				else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
			}
		});
		render();
		void this.commands.executeCommand<{ parent?: string; jdkHome?: string; buildSystem?: 'intellij' | 'maven' | 'gradle';
			gradleDsl?: 'kotlin' | 'groovy'; groupId?: string; createGitRepository?: boolean;
			addSampleCode?: boolean }>('rocketbrain.java.newProject.defaults').then(defaults => {
			if (closed || !defaults) return;
			if (!editedDefaults.has('parent')) state.parent = defaults.parent || '';
			state.detectedJdkHome = defaults.jdkHome || '';
			if (!editedDefaults.has('jdkHome') && !state.jdkHome) state.jdkHome = state.detectedJdkHome;
			if (!editedDefaults.has('buildSystem') && defaults.buildSystem) state.buildSystem = defaults.buildSystem;
			if (!editedDefaults.has('gradleDsl') && defaults.gradleDsl) state.gradleDsl = defaults.gradleDsl;
			if (!editedDefaults.has('groupId') && defaults.groupId) state.groupId = defaults.groupId;
			if (!editedDefaults.has('createGitRepository') && defaults.createGitRepository !== undefined) state.createGitRepository = defaults.createGitRepository;
			if (!editedDefaults.has('addSampleCode') && defaults.addSampleCode !== undefined) state.addSampleCode = defaults.addSampleCode;
			updateLocation();
			if (state.stage === 'form') render();
		}).catch(() => { /* The user can choose a location and JDK manually. */ });
		win?.requestAnimationFrame(() => categories.querySelector<HTMLElement>('.rb-clone-tab')?.focus());
	}

	private openCloneRepository(): void {
		if (this.closeDialog || this.disposed) return;
		const cloneMode = this.currentMode();
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog');
		dialog.setAttribute('role', 'dialog');
		dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Clone Repository');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title');
		title.textContent = 'Clone Repository';
		const closeButton = this.element('button', 'rb-clone-close');
		closeButton.type = 'button';
		closeButton.textContent = '×';
		closeButton.setAttribute('aria-label', 'Close');
		header.append(title, closeButton);
		const body = this.element('div', 'rb-clone-body');
		const tabs = this.element('nav', 'rb-clone-tabs');
		tabs.setAttribute('role', 'tablist');
		tabs.setAttribute('aria-label', 'Repository provider');
		const content = this.element('div', 'rb-clone-content');
		body.append(tabs, content);
		const footer = this.element('div', 'rb-clone-footer');
		const status = this.element('div', 'rb-clone-status');
		status.setAttribute('role', 'status');
		status.setAttribute('aria-live', 'polite');
		const actions = this.element('div', 'rb-clone-actions');
		footer.append(status, actions);
		dialog.append(header, body, footer);
		backdrop.append(dialog);
		this.root.append(backdrop);

		const state = {
			provider: 'url' as CloneProvider,
			enterpriseGitMode: false, enterpriseGitRemote: '',
			stage: 'form' as 'form' | 'cloning' | 'confirmOpen' | 'trust' | 'windowChoice' | 'opening',
			url: '', destination: '', parent: '', destinationEdited: false,
			urlByProvider: {} as Partial<Record<CloneProvider, string>>,
			shallow: false, depth: 1, recurseSubmodules: true, server: '', token: '', rememberToken: true,
			serverByProvider: {} as Partial<Record<CloneProvider, string>>,
			knownAccounts: [] as { provider: CloneProvider; server: string; accountLabel: string; accountId?: string }[],
			pendingTrust: 'trust' as 'trust' | 'safeMode',
			accountLabels: {} as Partial<Record<CloneProvider, string>>,
			accountServers: {} as Partial<Record<CloneProvider, string>>,
			selectedAccountIds: {} as Partial<Record<CloneProvider, string>>,
			connectedAccountIds: {} as Partial<Record<CloneProvider, string>>,
			repositories: {} as Partial<Record<CloneProvider, { name: string; url: string }[]>>,
			repositoryListTruncated: {} as Partial<Record<CloneProvider, boolean>>,
			repositoryNextPage: {} as Partial<Record<CloneProvider, number>>,
			repositoryPageBusy: {} as Partial<Record<CloneProvider, boolean>>,
			repositoryPageError: {} as Partial<Record<CloneProvider, string>>,
			repositorySearchQuery: {} as Partial<Record<CloneProvider, string>>,
			repositorySearchResults: {} as Partial<Record<CloneProvider, { name: string; url: string }[]>>,
			repositorySearchTruncated: {} as Partial<Record<CloneProvider, boolean>>,
			repositorySearchBusy: {} as Partial<Record<CloneProvider, boolean>>,
			repositorySearchError: {} as Partial<Record<CloneProvider, string>>,
			selectedRepository: {} as Partial<Record<CloneProvider, string>>,
			authMode: 'browser' as 'browser' | 'token',
			busy: false, authenticating: false, error: '', info: '', clonedPath: '', progress: ''
		};
		let closed = false;
		let pollTimer: number | undefined;
		let repositorySearchTimer: number | undefined;
		let repositorySearchGeneration = 0;
		let accountRequestGeneration = 0;
		let placementLookupPending = false;
		const accountSelectionTouched = new Set<CloneProvider>();
		const win = document.defaultView;
		const enterpriseServerUrl = (): URL | undefined => {
			try {
				const raw = state.server.trim();
				if (!raw) return undefined;
				const server = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
				if (server.protocol !== 'https:' || server.username || server.password || server.search || server.hash ||
					server.pathname !== '/' && server.pathname !== '') return undefined;
				return server;
			} catch { return undefined; }
		};
		const accountServer = (provider: CloneProvider) =>
			provider === 'github' ? 'https://github.com' :
				provider === 'githubEnterprise' ? enterpriseServerUrl()?.origin ?? state.server.trim() : state.server.trim();
		const usingEnterpriseGit = () => state.provider === 'githubEnterprise' && state.enterpriseGitMode;
		const enterpriseGitServer = (): string | undefined => {
			const remote = state.enterpriseGitRemote.trim();
			try {
				const url = new URL(remote);
				if (url.username && !(url.protocol === 'ssh:' && url.username === 'git') ||
					url.password || url.search || url.hash || !url.hostname || url.pathname === '/') return undefined;
				if (url.protocol === 'https:') return url.origin;
				if (url.protocol === 'ssh:') return new URL(`https://${url.hostname}`).origin;
			} catch { /* SCP-style Git remotes are parsed below. */ }
			const scp = /^git@([^:\s]+):([^\s?#]+)$/.exec(remote);
			if (scp) {
				try { return new URL(`https://${scp[1]}`).origin; } catch { return undefined; }
			}
			return undefined;
		};
		const connectedAccount = (provider: CloneProvider) =>
			Boolean(state.accountLabels[provider] && state.accountServers[provider] === accountServer(provider) &&
				state.connectedAccountIds[provider] === state.selectedAccountIds[provider]);
		const sameKnownAccount = (left: { provider: CloneProvider; server: string; accountLabel: string; accountId?: string },
			right: { provider: CloneProvider; server: string; accountLabel: string; accountId?: string }) =>
			left.provider === right.provider && left.server === right.server &&
				(left.accountId && right.accountId ? left.accountId === right.accountId :
					left.accountLabel === right.accountLabel);
		const knownAccountFor = (provider: CloneProvider, server: string, accountId?: string) =>
			state.knownAccounts.find(account => account.provider === provider && account.server === server &&
				(accountId ? account.accountId === accountId : !account.accountId));
		const invalidateAccountRequest = () => {
			accountRequestGeneration++;
			state.repositoryPageBusy = {};
			if (state.authenticating) {
				void this.commands.executeCommand('rocketbrain.cancelCloneAuthentication').then(undefined, () => {});
			}
			state.authenticating = false;
			state.busy = false;
		};
		const clearRepositorySearch = (provider?: CloneProvider) => {
			if (repositorySearchTimer !== undefined) win?.clearTimeout(repositorySearchTimer);
			repositorySearchTimer = undefined;
			repositorySearchGeneration++;
			if (provider) {
				state.repositorySearchQuery[provider] = '';
				state.repositorySearchResults[provider] = undefined;
				state.repositorySearchTruncated[provider] = false;
				state.repositorySearchBusy[provider] = false;
				state.repositorySearchError[provider] = '';
			}
		};
		const stopPolling = () => {
			if (pollTimer !== undefined) win?.clearTimeout(pollTimer);
			pollTimer = undefined;
		};
		const finish = () => {
			if (closed) return;
			closed = true;
			stopPolling();
			clearRepositorySearch();
			accountRequestGeneration++;
			if (state.authenticating) {
				void this.commands.executeCommand('rocketbrain.cancelCloneAuthentication').then(undefined, () => {});
			}
			state.token = '';
			this.closeDialog = undefined;
			backdrop.remove();
			previous?.focus?.();
		};
		this.closeDialog = finish;
		const command = async (name: string, payload?: unknown): Promise<CloneCommandResult> => {
			try {
				return await this.commands.executeCommand<CloneCommandResult>(name, payload) ??
					{ status: 'failed', code: 'command-error' };
			} catch {
				return { status: 'failed', code: 'command-error' };
			}
		};
		const setError = (message: string) => {
			state.error = message;
			state.info = '';
			renderStatus();
		};
		const pathName = (url: string) => {
			const last = url.trim().replace(/[\\/]+$/, '').split(/[\\/:]/).at(-1) ?? '';
			return last.replace(/\.git$/i, '').replace(/[<>:"|?*]/g, '').replace(/[. ]+$/, '').slice(0, 120);
		};
		const destinationFrom = (parent: string, url: string) => {
			const name = pathName(url);
			if (!parent || !name) return parent;
			return parent.replace(/[\\/]+$/, '') + (parent.includes('\\') ? '\\' : '/') + name;
		};
		const updateDestination = () => {
			if (!state.destinationEdited && state.parent) state.destination =
				destinationFrom(state.parent, usingEnterpriseGit() ? state.enterpriseGitRemote : state.url);
		};
		const makeButton = (label: string, action: () => void, primary = false, disabled = false) => {
			const button = this.element('button', 'rb-clone-button' + (primary ? ' rb-clone-primary' : ''));
			button.type = 'button';
			button.textContent = label;
			button.disabled = disabled;
			button.addEventListener('click', action);
			return button;
		};
		const setBrowseIcon = (button: HTMLButtonElement) => {
			const icon = this.element('span', 'codicon codicon-folder');
			icon.setAttribute('aria-hidden', 'true');
			button.replaceChildren(icon);
		};
		const makeInput = (value: string, label: string, onInput: (value: string) => void, type = 'text') => {
			const input = this.element('input', 'rb-clone-input');
			input.type = type;
			input.value = value;
			input.setAttribute('aria-label', label);
			input.addEventListener('input', () => onInput(input.value));
			return input;
		};
		const makeRow = (label: string, control: HTMLElement) => {
			const row = this.element('div', 'rb-clone-row');
			const caption = this.element('span', 'rb-clone-label');
			caption.textContent = label;
			row.append(caption, control);
			return row;
		};
		const makeSubmoduleOption = () => {
			const option = this.element('label', 'rb-clone-submodules');
			const checkbox = this.element('input', '');
			checkbox.type = 'checkbox';
			checkbox.setAttribute('aria-label', 'Clone submodules');
			checkbox.checked = state.recurseSubmodules;
			checkbox.addEventListener('change', () => { state.recurseSubmodules = checkbox.checked; });
			const caption = this.element('span', '');
			caption.textContent = 'Clone submodules';
			option.append(checkbox, caption);
			return option;
		};
		const renderStatus = () => {
			status.classList.toggle('rb-clone-error', Boolean(state.error));
			status.textContent = state.error || state.info || state.progress;
		};
		const validDestination = () => /^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(state.destination.trim());
		const validClone = () => !state.busy &&
			Boolean((usingEnterpriseGit() ? state.enterpriseGitRemote : state.url).trim()) &&
			(!usingEnterpriseGit() || Boolean(enterpriseGitServer())) && validDestination() &&
			(state.provider === 'url' || usingEnterpriseGit() || Boolean(connectedAccount(state.provider) &&
				state.selectedRepository[state.provider] === state.url)) &&
			(!state.shallow || Number.isInteger(state.depth) && state.depth >= 1 && state.depth <= 1000000);
		const pollStatus = async () => {
			if (closed || state.stage !== 'cloning') return;
			const result = await command('rocketbrain.cloneStatus');
			if (closed || state.stage !== 'cloning') return;
			const progressPhases: Record<string, string> = { starting: 'Starting', connecting: 'Connecting',
				receiving: 'Receiving objects', resolving: 'Resolving deltas', checkout: 'Checking out files',
				submodules: 'Fetching submodules', publish: 'Finishing clone…' };
			if (result.status !== 'failed' && result.phase && Object.hasOwn(progressPhases, result.phase)) {
				const percentage = Number.isInteger(result.percent) && result.percent! >= 0 && result.percent! <= 100 ?
					` · ${result.percent}%` : '';
				if (state.info === 'Cloning repository…') state.info = '';
				state.progress = `${progressPhases[result.phase]}${percentage}`;
				renderStatus();
			}
			pollTimer = win?.setTimeout(() => { void pollStatus(); }, 700);
		};
		const cancelClone = async () => {
			state.info = 'Cancelling clone…';
			renderStatus();
			const result = await command('rocketbrain.cancelClone');
		if (result.status === 'failed') setError(cloneFailureText(result, 'Could not cancel the clone.'));
		};
		const startClone = async () => {
			if (state.busy || !validClone()) return;
			state.busy = true;
			state.stage = 'cloning';
			state.error = '';
			state.info = 'Cloning repository…';
			state.progress = '';
			render();
			void pollStatus();
			const directEnterpriseGit = usingEnterpriseGit();
			const result = await command('rocketbrain.cloneRepository', {
				provider: state.provider,
				url: (directEnterpriseGit ? state.enterpriseGitRemote : state.url).trim(),
				destination: state.destination.trim(),
				shallow: state.shallow, depth: state.depth, recurseSubmodules: state.recurseSubmodules,
				server: directEnterpriseGit ? enterpriseGitServer() : accountServer(state.provider) || undefined,
				...(directEnterpriseGit || state.provider !== 'url' && /^(?:git@|ssh:\/\/)/i.test(state.url) ?
					{ credentialMode: 'git' } : state.provider !== 'url' && { credentialMode: 'account',
					accountId: state.selectedAccountIds[state.provider] }),
				openAfterClone: false
			});
			stopPolling();
			if (closed) return;
			state.busy = false;
			state.progress = '';
			if (result.status === 'cloned' && result.destination) {
				state.clonedPath = result.destination;
				if (cloneMode === 'database') {
					await command('rocketbrain.db.project.noteClonedDirectory', { path: result.destination });
				}
				state.stage = 'confirmOpen';
				state.info = '';
			} else {
				state.stage = 'form';
				state.info = result.status === 'cancelled' ? 'Clone cancelled.' : '';
				state.error = result.status === 'cancelled' ? '' :
					cloneFailureText(result, 'The repository could not be cloned.');
			}
			render();
		};
		const reloadRepositories = async (provider: CloneProvider) => {
			if (state.busy) return;
			clearRepositorySearch(provider);
			const server = accountServer(provider);
			const accountId = state.selectedAccountIds[provider];
			const generation = ++accountRequestGeneration;
			state.repositories[provider] = [];
			state.repositoryListTruncated[provider] = false;
			state.repositoryNextPage[provider] = undefined;
			state.repositoryPageBusy[provider] = false;
			state.repositoryPageError[provider] = '';
			state.busy = true;
			state.error = '';
			state.info = 'Loading repositories…';
			render();
			const listed = await command('rocketbrain.cloneListRepositories',
				{ provider, server: server || undefined, accountId });
			if (closed || generation !== accountRequestGeneration || state.provider !== provider ||
				accountServer(provider) !== server || state.selectedAccountIds[provider] !== accountId) return;
			state.busy = false;
			state.info = '';
			if (listed.status === 'listed') {
				state.repositories[provider] = listed.repositories ?? [];
				state.repositoryListTruncated[provider] = listed.truncated === true;
				state.repositoryNextPage[provider] = listed.nextPage;
				const known = knownAccountFor(provider, server, accountId);
				if (known) {
					state.accountLabels[provider] = known.accountLabel;
					state.accountServers[provider] = server;
					state.connectedAccountIds[provider] = accountId;
				}
			}
			else if (listed.status === 'cancelled') state.info = 'Repository listing cancelled.';
			else {
				state.error = cloneFailureText(listed, 'Repository list could not be loaded.');
				if (listed.code === 'authentication-required' || listed.code === 'authentication-failed') {
					state.accountLabels[provider] = undefined;
					state.accountServers[provider] = undefined;
					state.connectedAccountIds[provider] = undefined;
				}
			}
			render();
		};
		const loadMoreRepositories = async (provider: CloneProvider) => {
			const page = state.repositoryNextPage[provider];
			if (!page || state.repositoryPageBusy[provider] || !connectedAccount(provider)) return;
			const server = accountServer(provider);
			const accountId = state.selectedAccountIds[provider];
			const generation = accountRequestGeneration;
			state.repositoryPageBusy[provider] = true;
			state.repositoryPageError[provider] = '';
			render();
			const listed = await command('rocketbrain.cloneListRepositories',
				{ provider, server: server || undefined, accountId, page });
			if (closed || generation !== accountRequestGeneration || state.provider !== provider ||
				accountServer(provider) !== server || state.selectedAccountIds[provider] !== accountId ||
				state.repositoryNextPage[provider] !== page) return;
			state.repositoryPageBusy[provider] = false;
			if (listed.status === 'listed' && listed.page === page) {
				const existing = new Set((state.repositories[provider] ?? []).map(item => item.url));
				const additions = (listed.repositories ?? []).filter(item => !existing.has(item.url) && existing.add(item.url));
				state.repositories[provider] = [...(state.repositories[provider] ?? []), ...additions];
				state.repositoryListTruncated[provider] = listed.truncated === true;
				state.repositoryNextPage[provider] = listed.nextPage;
			} else {
				state.repositoryPageError[provider] = listed.status === 'cancelled' ?
					'Repository loading was cancelled.' : cloneFailureText(listed, 'More repositories could not be loaded.');
			}
			render();
		};
		const searchRepositories = async (provider: CloneProvider, server: string, accountId: string | undefined,
			query: string, generation: number) => {
			const result = await command('rocketbrain.cloneListRepositories',
				{ provider, server: server || undefined, accountId, query });
			if (closed || generation !== repositorySearchGeneration || state.provider !== provider ||
				accountServer(provider) !== server || state.selectedAccountIds[provider] !== accountId ||
				state.repositorySearchQuery[provider]?.trim() !== query) return;
			state.repositorySearchBusy[provider] = false;
			if (result.status === 'listed') {
				state.repositorySearchResults[provider] = result.repositories ?? [];
				state.repositorySearchTruncated[provider] = result.truncated === true;
				state.repositorySearchError[provider] = '';
			} else {
				state.repositorySearchError[provider] = result.status === 'cancelled' ? '' :
					cloneFailureText(result, 'Server repository search failed.');
			}
			const activeSearch = document.activeElement?.classList.contains('rb-clone-repository-search');
			render();
			if (activeSearch) content.querySelector<HTMLInputElement>('.rb-clone-repository-search')?.focus();
		};
		const selectSavedAccount = (provider: CloneProvider,
			account: { provider: CloneProvider; server: string; accountLabel: string; accountId?: string }) => {
			accountSelectionTouched.add(provider);
			invalidateAccountRequest();
			clearRepositorySearch(provider);
			state.selectedAccountIds[provider] = account.accountId;
			state.connectedAccountIds[provider] = undefined;
			state.accountLabels[provider] = undefined;
			state.accountServers[provider] = undefined;
			state.server = account.server;
			state.serverByProvider[provider] = account.server;
			state.selectedRepository[provider] = undefined;
			state.url = '';
			updateDestination();
			void reloadRepositories(provider);
		};
		const switchProvider = (provider: CloneProvider) => {
			invalidateAccountRequest();
			clearRepositorySearch(state.provider);
			state.urlByProvider[state.provider] = state.url;
			state.serverByProvider[state.provider] = state.server;
			state.provider = provider;
			const known = state.knownAccounts.find(saved => saved.provider === provider &&
				saved.accountId === state.selectedAccountIds[provider]) ??
				state.knownAccounts.find(saved => saved.provider === provider);
			state.selectedAccountIds[provider] = known?.accountId;
			state.server = known?.server ?? state.serverByProvider[provider] ??
				(provider === 'gitlab' ? 'https://gitlab.com' : '');
			state.url = state.urlByProvider[provider] ?? state.selectedRepository[provider] ?? '';
			if (provider !== 'url' && !connectedAccount(provider)) {
				state.selectedRepository[provider] = undefined;
				state.url = '';
			}
			updateDestination();
			state.token = '';
			state.error = ''; state.info = ''; render();
			if (provider !== 'url' && known && !connectedAccount(provider) && !usingEnterpriseGit())
				void reloadRepositories(provider);
		};
		const switchEnterpriseGitMode = (enabled: boolean) => {
			if (state.provider !== 'githubEnterprise' || state.enterpriseGitMode === enabled || state.busy) return;
			invalidateAccountRequest();
			clearRepositorySearch('githubEnterprise');
			state.enterpriseGitMode = enabled;
			state.error = ''; state.info = '';
			updateDestination();
			render();
			if (!enabled && state.knownAccounts.some(account => account.provider === 'githubEnterprise') &&
				!connectedAccount('githubEnterprise')) void reloadRepositories('githubEnterprise');
		};
		const authenticate = async (source: 'token' | 'cli' = 'token') => {
			if (state.busy) return;
			if (state.provider !== 'github' && !state.server.trim()) {
				setError('Enter a server address.');
				return;
			}
			const provider = state.provider;
			// The observed Enterprise form has one Log In action. When its token field
			// is empty, use the already signed-in GitHub CLI account for that server.
			const useCli = source === 'cli' || provider === 'githubEnterprise' && !state.token.trim();
			const token = useCli ? '' : state.token;
			state.token = '';
			const server = accountServer(provider);
			const generation = ++accountRequestGeneration;
			state.busy = true;
			state.authenticating = true;
			state.error = '';
			state.info = 'Connecting account…';
			render();
			const result = await command('rocketbrain.cloneAuthenticate', {
				provider, server: server || undefined,
				token: token || undefined, rememberToken: !useCli && state.rememberToken,
				...(useCli ? { authSource: 'cli' } : {})
			});
			if (closed || generation !== accountRequestGeneration || state.provider !== provider ||
				accountServer(provider) !== server) return;
			if (result.status === 'connected') {
				accountSelectionTouched.add(provider);
				const knownResult = await command('rocketbrain.cloneKnownAccounts');
				if (closed || generation !== accountRequestGeneration || state.provider !== provider ||
					accountServer(provider) !== server) return;
				if (knownResult.status === 'listed' && Array.isArray(knownResult.accounts) && knownResult.accounts.length) {
					state.knownAccounts = knownResult.accounts.filter(account => account &&
						['github', 'githubEnterprise', 'gitlab'].includes(account.provider) &&
						typeof account.server === 'string' && /^https:\/\//i.test(account.server) &&
						typeof account.accountLabel === 'string' && account.accountLabel.length > 0 &&
						(account.accountId === undefined || /^[a-f0-9]{64}$/.test(account.accountId)));
				}
				const accountLabel = result.accountLabel || 'Connected';
				const found = state.knownAccounts.find(account => account.provider === provider &&
					account.server === server && account.accountLabel === accountLabel);
				const accountId = result.accountId ?? found?.accountId;
				state.selectedAccountIds[provider] = accountId;
				state.connectedAccountIds[provider] = accountId;
				state.accountLabels[provider] = accountLabel;
				state.accountServers[provider] = server;
				if (!found) state.knownAccounts.push({ provider, server, accountLabel, accountId });
				state.authenticating = false;
				state.busy = false;
				state.info = '';
				state.error = '';
				await reloadRepositories(provider);
				return;
			} else {
				state.authenticating = false;
				state.busy = false;
				if (result.status === 'cancelled') state.info = 'Account sign-in cancelled.';
				else state.error = cloneFailureText(result, 'Account connection failed.');
				if (result.code === 'browser-auth-unavailable') state.authMode = 'token';
			}
			render();
		};
		const openCloned = async (trust: 'trust' | 'safeMode', openInNewWindow: boolean,
			placement?: 'attach') => {
			state.stage = 'opening';
			state.error = '';
			state.info = 'Checking project trust…';
			render();
			try {
				const requested = URI.file(state.destination);
				const cloned = URI.file(state.clonedPath);
				const normalize = (path: string) => {
					const trimmed = path.replace(/[\\/]+$/, '');
					return isWindows ? trimmed.toLowerCase() : trimmed;
				};
				if (!state.clonedPath || normalize(requested.fsPath) !== normalize(cloned.fsPath)) {
					throw new Error('The cloned location differs from the selected destination.');
				}
				const expected = trust === 'trust';
				await this.workspaceTrust.setUrisTrust([cloned], expected);
				const actual = await this.workspaceTrust.getUriTrustInfo(cloned);
				if (actual.trusted !== expected) {
					throw new Error(expected ? 'Project trust could not be confirmed.' :
						'Safe Mode is unavailable because this folder is already trusted through a parent location.');
				}
			} catch (error) {
				if (closed) return;
				state.stage = 'trust';
					const message = error instanceof Error ? error.message : '';
					setError(['The cloned location differs from the selected destination.',
						'Project trust could not be confirmed.',
						'Safe Mode is unavailable because this folder is already trusted through a parent location.']
						.includes(message) ? message : 'Project trust could not be confirmed.');
				render();
				return;
			}
			state.info = 'Opening project…';
			renderStatus();
			const result = await command('rocketbrain.openClonedProject', { path: state.clonedPath,
				openInNewWindow, safeMode: trust === 'safeMode',
				...(placement && { placement }),
				productMode: cloneMode === 'database' ? 'datagrip' : 'intellij' });
			if (closed) return;
			if (result.status === 'opening' || result.status === 'attached' || result.status === 'imported' ||
				result.status === 'review-required' || result.status === 'source-indexed') {
				if (result.status === 'attached' && result.model === 'datagrip') {
					this.notifications.info('Cloned directory attached to the current DataGrip project.');
				} else if (result.model === 'datagrip') {
					this.notifications.info(result.safeMode ?
						'DataGrip project opened in Safe Mode. Trust it before using Git and database tools.' :
						'DataGrip project opened. Its Files and Git directory mapping can be reviewed in Settings.');
				} else if (result.status === 'imported') {
					this.notifications.info(result.completeness === 'partial'
						? 'Java project components are available, but the full Gradle model is unverified. Review Java Projects.'
						: 'Java project imported. Review its components in Java Projects.');
				} else if (result.status === 'source-indexed') {
					this.notifications.info('Java source index attached. Gradle model import remains incomplete; source navigation is available in Java Projects.');
				} else if (result.status === 'review-required') {
					const reviewedRoots = result.reason === 'source-roots-unobserved' &&
						Number.isSafeInteger(result.expectedJavaRoots) && result.expectedJavaRoots! > 0 &&
						Number.isSafeInteger(result.observedJavaRoots) && result.observedJavaRoots! >= 0 &&
						result.observedJavaRoots! < result.expectedJavaRoots! &&
						result.unobservedJavaRoots === result.expectedJavaRoots! - result.observedJavaRoots!;
					const reviewedModules = reviewedRoots && Number.isSafeInteger(result.reviewedModules) &&
						result.reviewedModules! > 0 && Number.isSafeInteger(result.observedModules) &&
						result.observedModules! >= 0 && result.observedModules! <= result.reviewedModules! &&
						result.unobservedReviewedModules === result.reviewedModules! - result.observedModules!;
					const modules = reviewedModules
						? `${result.observedModules}/${result.reviewedModules} reviewed Java modules and ` : '';
					const roots = reviewedRoots
						? `JDT reported ${modules}${result.observedJavaRoots}/${result.expectedJavaRoots} reviewed Java source roots. ` : '';
					const noNew = result.noNewJdtComponent === true
						? 'No new JDT project component was observed during this import attempt. ' : '';
					this.notifications.info(`Repository cloned. ${roots}${noNew}Java import needs review in Java Projects.`);
				} else if (result.requiresContinuation) {
					this.notifications.info('Project folder opened. Java import continues in the opened window; check Java Projects for its result.');
				} else if (result.model === 'folder') {
					this.notifications.info('Project folder opened. Select its build file with Import Project to configure Java.');
				} else if (result.safeMode) {
					this.notifications.info('Project opened in Safe Mode. Trust it before importing Java.');
				}
				finish();
			}
			else {
				state.stage = 'trust';
				const nextStep: Record<string, string> = {
					'cancelled': 'Opening the project was cancelled. You can try again.',
					'setup-needed': 'Finish Java Setup, then choose how to open the project again.',
					'trust-needed': 'The project is waiting for workspace trust. Review the trust choice and try again.',
					'engine-not-ready': 'The Java engine is not ready. Start it and try opening the project again.',
					'model-ambiguous': 'Choose a project model in the import review, then try again.',
					'descriptor-ambiguous': 'The project descriptor needs review before it can be opened.'
				};
				setError(nextStep[result.status] || cloneFailureText(result, 'The project could not be opened.'));
				render();
			}
		};
		const finishWithoutOpening = () => {
			if (cloneMode === 'database') this.notifications.info(
				Number(this.context.getContextKeyValue('workspaceFolderCount')) > 0 ?
					'Clone complete. Use Files > Attach Directory to Project, then Settings > Version Control > Directory Mappings.' :
					'Clone complete. Open the cloned directory as a DataGrip project when you are ready.');
			finish();
		};
		const render = () => {
			tabs.replaceChildren();
			content.replaceChildren();
			actions.replaceChildren();
			const followup = state.stage === 'confirmOpen' || state.stage === 'trust' ||
				state.stage === 'windowChoice' || state.stage === 'opening';
			dialog.classList.toggle('rb-clone-followup', followup);
			tabs.hidden = followup;
			if (state.stage === 'confirmOpen') {
				const question = this.element('p', 'rb-clone-question');
				question.textContent = 'Would you like to create a project from the cloned sources?';
				content.append(question);
				actions.append(makeButton('Yes', () => { state.stage = 'trust'; render(); }, true),
					makeButton('No', finishWithoutOpening));
			} else if (state.stage === 'trust') {
				const question = this.element('p', 'rb-clone-question');
				question.textContent = 'Trust this project?';
				content.append(question);
				const chooseTrust = async (trust: 'trust' | 'safeMode') => {
					if (placementLookupPending) return;
					placementLookupPending = true;
					try {
						const hasOpenProject = Number(this.context.getContextKeyValue('workspaceFolderCount')) > 0;
						const projectWindowPolicy = this.configuration.getValue<string>(cloneMode === 'database' ?
							'rocketbrain.datagrip.openProjectIn' : 'rocketbrain.java.openProjectIn');
						let defaultProject = false;
						if (cloneMode === 'database' && !hasOpenProject) {
							const current = await command('rocketbrain.db.project.currentKind');
							if (closed || state.stage !== 'trust') return;
							if (current.status !== 'listed' || !['default', 'none'].includes(current.projectKind ?? '')) {
								setError('The current DataGrip project could not be determined. Try again.');
								return;
							}
							defaultProject = current.projectKind === 'default';
						}
						if (defaultProject || (hasOpenProject && projectWindowPolicy !== 'newWindow' &&
							projectWindowPolicy !== 'thisWindow')) {
							state.pendingTrust = trust;
							state.stage = 'windowChoice';
							render();
						} else void openCloned(trust, hasOpenProject && projectWindowPolicy === 'newWindow');
					} finally { placementLookupPending = false; }
				};
				actions.append(makeButton('Trust Project', () => { void chooseTrust('trust'); }, true),
					makeButton('Preview in Safe Mode', () => { void chooseTrust('safeMode'); }),
					makeButton("Don't Open", finishWithoutOpening));
			} else if (state.stage === 'windowChoice') {
				const question = this.element('p', 'rb-clone-question');
				question.textContent = 'Where would you like to open the cloned project?';
				content.append(question);
				actions.append(...(cloneMode === 'database' ? [makeButton('Attach', () => {
					void openCloned(state.pendingTrust, false, 'attach');
				})] : []), makeButton('This Window', () => { void openCloned(state.pendingTrust, false); }, true),
					makeButton('New Window', () => { void openCloned(state.pendingTrust, true); }),
					makeButton('Cancel', () => { state.stage = 'trust'; render(); }));
			} else if (state.stage === 'opening') {
				const message = this.element('p', 'rb-clone-question');
				message.textContent = 'Opening project…';
				content.append(message);
			} else if (state.stage === 'cloning') {
				const message = this.element('p', 'rb-clone-question');
				message.textContent = 'Cloning repository…';
				content.append(message);
				actions.append(makeButton('Cancel', () => { void cancelClone(); }));
			} else {
				const tabItems: { provider: CloneProvider; label: string; icon: string }[] = [
					{ provider: 'url', label: 'Repository URL', icon: 'repo' },
					{ provider: 'github', label: 'GitHub', icon: 'github' },
					{ provider: 'githubEnterprise', label: 'GitHub Enterprise', icon: 'github' },
					{ provider: 'gitlab', label: 'GitLab', icon: 'repo' }
				];
				for (const item of tabItems) {
					const button = this.element('button', 'rb-clone-tab');
					button.type = 'button';
					button.setAttribute('role', 'tab');
					button.setAttribute('aria-selected', String(state.provider === item.provider));
					button.classList.toggle('rb-clone-tab-selected', state.provider === item.provider);
					const icon = this.element('span', `codicon codicon-${item.icon}`);
					icon.setAttribute('aria-hidden', 'true');
					const text = this.element('span', 'rb-clone-tab-text');
					text.textContent = item.label;
					button.append(icon, text);
					if (item.provider !== 'url') {
						const account = this.element('span', 'rb-clone-account');
						const knownCount = state.knownAccounts.filter(saved => saved.provider === item.provider).length;
						account.textContent = (item.provider === state.provider &&
							!(item.provider === 'githubEnterprise' && state.enterpriseGitMode) && connectedAccount(item.provider)
							? state.accountLabels[item.provider] : undefined) ||
							(knownCount ? `${knownCount} saved account${knownCount === 1 ? '' : 's'}` : 'No accounts');
						button.append(account);
					}
					button.addEventListener('click', () => switchProvider(item.provider));
					tabs.append(button);
				}
				const cloneButton = makeButton('Clone', () => { void startClone(); }, true, true);
				if (state.provider === 'url' || usingEnterpriseGit()) {
					const directEnterpriseGit = usingEnterpriseGit();
					if (directEnterpriseGit) {
						const heading = this.element('h3', 'rb-clone-provider-heading');
						heading.textContent = 'Clone with Git credentials or SSH';
						content.append(heading);
						const hint = this.element('p', 'rb-clone-hint');
						hint.textContent = 'Enter a repository URL on your GitHub Enterprise server. HTTPS uses your existing Git credentials; SSH uses your configured key.';
						content.append(hint);
						const useAccount = makeButton('Use account login…', () => switchEnterpriseGitMode(false));
						useAccount.classList.add('rb-clone-link'); content.append(useAccount);
					} else {
						const version = this.element('div', 'rb-clone-version');
						const versionLabel = this.element('span', '');
						versionLabel.textContent = 'Version control:';
						const git = this.element('select', 'rb-clone-select');
						const option = this.element('option', '');
						option.value = 'git'; option.textContent = 'Git'; git.append(option);
						const plugins = makeButton('More via plugins…', () =>
							setError('Additional version control providers are not available yet.'));
						plugins.classList.add('rb-clone-link');
						version.append(versionLabel, git, plugins);
						content.append(version);
					}
					const urlLabel = directEnterpriseGit ? 'Enterprise repository URL' : 'URL';
					const urlInput = makeInput(directEnterpriseGit ? state.enterpriseGitRemote : state.url, urlLabel, value => {
						if (directEnterpriseGit) state.enterpriseGitRemote = value;
						else state.url = value;
						updateDestination();
						destinationInput.value = state.destination;
						cloneButton.disabled = !validClone();
					});
					urlInput.autocomplete = 'url';
					content.append(makeRow(`${urlLabel}:`, urlInput));
					const destinationRow = this.element('div', 'rb-clone-destination');
					const destinationInput = makeInput(state.destination, 'Clone into', value => {
						state.destination = value;
						state.destinationEdited = true;
						cloneButton.disabled = !validClone();
					});
					const browse = makeButton('Browse', () => { void (async () => {
						const parent = await this.commands.executeCommand<string | undefined>('rocketbrain.pickCloneDestination');
						if (!closed && parent) { state.parent = parent; state.destinationEdited = false; updateDestination(); destinationInput.value = state.destination; cloneButton.disabled = !validClone(); }
					})().catch(() => setError('Could not choose a destination folder.')); });
					browse.classList.add('rb-clone-browse');
					setBrowseIcon(browse);
					browse.setAttribute('aria-label', 'Choose parent folder');
					destinationRow.append(destinationInput, browse);
					content.append(makeRow('Clone into:', destinationRow));
					const shallow = this.element('label', 'rb-clone-shallow');
					const checkbox = this.element('input', '');
					checkbox.type = 'checkbox'; checkbox.checked = state.shallow;
					checkbox.addEventListener('change', () => { state.shallow = checkbox.checked; depth.disabled = !state.shallow; cloneButton.disabled = !validClone(); });
					const shallowText = this.element('span', ''); shallowText.textContent = 'Shallow clone with a history truncated to';
					const depth = makeInput(String(state.depth), 'Commits to clone', value => { state.depth = Number(value); cloneButton.disabled = !validClone(); }, 'number');
					depth.min = '1'; depth.max = '1000000'; depth.disabled = !state.shallow;
					const commits = this.element('span', ''); commits.textContent = 'commits';
					shallow.append(checkbox, shallowText, depth, commits);
					content.append(shallow);
					content.append(makeSubmoduleOption());
					cloneButton.disabled = !validClone();
					actions.append(cloneButton, makeButton('Cancel', finish));
				} else if (!connectedAccount(state.provider)) {
					const heading = this.element('h3', 'rb-clone-provider-heading');
					heading.textContent = `Log In to ${tabItems.find(item => item.provider === state.provider)?.label}`;
					content.append(heading);
					const savedAccounts = state.knownAccounts.filter(account => account.provider === state.provider);
					if (savedAccounts.length) {
						const saved = this.element('select', 'rb-clone-select rb-clone-saved-account');
						for (const [index, account] of savedAccounts.entries()) {
							const option = this.element('option', '');
							option.value = account.accountId ?? `legacy-${index}`;
							option.textContent = `${account.accountLabel} · ${account.server}`;
							saved.append(option);
						}
						const selectedSaved = savedAccounts.find(account => account.accountId &&
							account.accountId === state.selectedAccountIds[state.provider]) ??
							savedAccounts.find(account => account.server === state.server) ?? savedAccounts[0];
						saved.value = selectedSaved.accountId ?? `legacy-${savedAccounts.indexOf(selectedSaved)}`;
						saved.setAttribute('aria-label', 'Account');
						const useSaved = makeButton('Use saved account', () => {
							const selected = savedAccounts.find((account, index) =>
								(account.accountId ?? `legacy-${index}`) === saved.value);
							if (selected) selectSavedAccount(state.provider, selected);
						});
						const savedRow = this.element('div', 'rb-clone-saved-accounts');
						savedRow.append(saved, useSaved);
						content.append(savedRow);
					}
					if (state.provider !== 'github') {
						const serverInput = makeInput(state.server, 'Server', value => {
							if (state.server !== value) {
								invalidateAccountRequest();
								state.server = value;
								accountSelectionTouched.add(state.provider);
								state.token = '';
								state.accountLabels[state.provider] = undefined;
								state.accountServers[state.provider] = undefined;
								state.selectedAccountIds[state.provider] = undefined;
								state.connectedAccountIds[state.provider] = undefined;
								state.selectedRepository[state.provider] = undefined;
								state.url = '';
								tokenInput.value = '';
								state.info = '';
								renderStatus();
								login.disabled = false;
							}
						generate.disabled = state.provider === 'githubEnterprise' ? !enterpriseServerUrl() :
							!/^https:\/\//i.test(value.trim());
						});
						const serverRow = makeRow('Server:', serverInput);
						content.append(serverRow);
						const tokenInput = makeInput(state.token, 'Token', value => { state.token = value; }, 'password');
						const tokenRow = this.element('div', 'rb-clone-token-row');
						const generate = makeButton('Generate…', () => {
							try {
							const target = state.provider === 'githubEnterprise' ? enterpriseServerUrl() : new URL(state.server.trim());
							if (!target || target.protocol !== 'https:') throw new Error('Use an HTTPS server address.');
								const path = state.provider === 'githubEnterprise' ? '/settings/tokens/new' : '/-/user_settings/personal_access_tokens';
								void this.commands.executeCommand('vscode.open', URI.parse(new URL(path, target).toString())).catch(() =>
									setError('Could not open the token settings page.'));
							} catch { setError('Use an HTTPS server address.'); }
						}, false, state.provider === 'githubEnterprise' ? !enterpriseServerUrl() :
							!/^https:\/\//i.test(state.server.trim()));
						generate.classList.add('rb-clone-generate');
						tokenRow.append(tokenInput, generate);
						content.append(makeRow('Token:', tokenRow));
						if (state.provider === 'githubEnterprise') {
							const hint = this.element('p', 'rb-clone-hint');
							hint.textContent = 'The following scopes must be granted to the access token: [repo, gist, read:org, workflow, read:user, user:email]';
							content.append(hint);
						}
					} else if (state.authMode === 'token') {
						const tokenInput = makeInput(state.token, 'Token', value => { state.token = value; }, 'password');
						content.append(makeRow('Token:', tokenInput));
					}
					const login = makeButton('Log In', () => { void authenticate(); }, false, state.busy);
					login.classList.add('rb-clone-login');
					content.append(login);
					if (state.provider === 'githubEnterprise') {
						const byGit = makeButton('Use existing Git credentials or SSH…', () => switchEnterpriseGitMode(true));
						byGit.classList.add('rb-clone-link'); content.append(byGit);
					}
					if (state.provider === 'github' && state.authMode === 'browser') {
						const tokenOption = makeButton('Use a token', () => { state.authMode = 'token'; state.token = ''; state.error = ''; render(); });
						tokenOption.classList.add('rb-clone-link');
						content.append(tokenOption);
					}
					if (state.provider === 'gitlab' || state.provider === 'github' && state.authMode === 'token') {
						const remember = this.element('label', 'rb-clone-remember-token');
						const checkbox = this.element('input', ''); checkbox.type = 'checkbox';
						checkbox.checked = state.rememberToken;
						checkbox.addEventListener('change', () => { state.rememberToken = checkbox.checked; });
						const caption = this.element('span', ''); caption.textContent = 'Remember entered token in this app';
						remember.append(checkbox, caption); content.append(remember);
						const policy = this.element('p', 'rb-clone-hint');
						policy.textContent = 'Clear this option to use the token for this session only.';
						content.append(policy);
					}
					cloneButton.disabled = !validClone();
					actions.append(cloneButton, makeButton('Cancel', finish));
				} else {
					const heading = this.element('h3', 'rb-clone-provider-heading');
					heading.textContent = `Repositories · ${state.accountLabels[state.provider]}`;
					content.append(heading);
					const accounts = state.knownAccounts.filter(account => account.provider === state.provider);
					if (accounts.length > 1) {
						const accountSelect = this.element('select', 'rb-clone-select rb-clone-saved-account');
						for (const [index, account] of accounts.entries()) {
							const option = this.element('option', '');
							option.value = account.accountId ?? `legacy-${index}`;
							option.textContent = `${account.accountLabel} · ${account.server}`;
							accountSelect.append(option);
						}
						const selectedSaved = accounts.find(account => account.accountId &&
							account.accountId === state.selectedAccountIds[state.provider]) ??
							accounts.find(account => account.server === state.server) ?? accounts[0];
						accountSelect.value = selectedSaved.accountId ?? `legacy-${accounts.indexOf(selectedSaved)}`;
						accountSelect.setAttribute('aria-label', 'Account');
						accountSelect.addEventListener('change', () => {
							const selected = accounts.find((account, index) =>
								(account.accountId ?? `legacy-${index}`) === accountSelect.value);
							if (selected) selectSavedAccount(state.provider, selected);
						});
						content.append(accountSelect);
					}
					const addAccount = makeButton('Add account…', () => {
						accountSelectionTouched.add(state.provider);
						invalidateAccountRequest();
						clearRepositorySearch(state.provider);
						state.accountLabels[state.provider] = undefined;
						state.accountServers[state.provider] = undefined;
						state.selectedAccountIds[state.provider] = undefined;
						state.connectedAccountIds[state.provider] = undefined;
						state.server = state.provider === 'gitlab' ? 'https://gitlab.com' : '';
						state.token = '';
						state.selectedRepository[state.provider] = undefined;
						render();
					});
					addAccount.classList.add('rb-clone-add-account');
					content.append(addAccount);
					if (state.provider === 'githubEnterprise') {
						const byGit = makeButton('Use existing Git credentials or SSH…', () => switchEnterpriseGitMode(true));
						byGit.classList.add('rb-clone-link'); content.append(byGit);
						const byUrl = makeButton('Use Repository URL…', () => switchProvider('url'));
						byUrl.classList.add('rb-clone-link'); content.append(byUrl);
					}
					if (state.error) {
						const retry = makeButton('Retry', () => { void reloadRepositories(state.provider); });
						retry.classList.add('rb-clone-retry');
						content.append(retry);
					}
					const search = makeInput(state.repositorySearchQuery[state.provider] ?? '', 'Search repositories', value => {
						const provider = state.provider;
						state.repositorySearchQuery[provider] = value;
						state.repositorySearchResults[provider] = undefined;
						state.repositorySearchTruncated[provider] = false;
						state.repositorySearchError[provider] = '';
						if (repositorySearchTimer !== undefined) win?.clearTimeout(repositorySearchTimer);
						repositorySearchTimer = undefined;
						const generation = ++repositorySearchGeneration;
						const query = value.trim();
						state.repositorySearchBusy[provider] = query.length >= 2;
						renderRepositories(value);
						if (query.length >= 2) {
							const server = accountServer(provider);
							const accountId = state.selectedAccountIds[provider];
							repositorySearchTimer = win?.setTimeout(() => {
								repositorySearchTimer = undefined;
								void searchRepositories(provider, server, accountId, query, generation);
							}, 350);
						}
					});
					search.classList.add('rb-clone-repository-search');
					search.placeholder = 'Search repositories';
					content.append(search);
					if (state.repositoryListTruncated[state.provider]) {
						const warning = this.element('p', 'rb-clone-hint rb-clone-repository-truncated');
						warning.textContent = 'More repositories are available. Load more, type at least two characters to search this server, or use Repository URL.';
						content.append(warning);
					}
					const searchInfo = this.element('p', 'rb-clone-hint rb-clone-repository-search-info');
					searchInfo.setAttribute('aria-live', 'polite');
					content.append(searchInfo);
					const list = this.element('div', 'rb-clone-repository-list');
					content.append(list);
					const renderRepositories = (query: string) => {
						list.replaceChildren();
						const provider = state.provider;
						const serverResults = query.trim().length >= 2 ? state.repositorySearchResults[provider] : undefined;
						const entries = serverResults ?? state.repositories[provider] ?? [];
						searchInfo.textContent = state.repositorySearchBusy[provider] ? 'Searching server…' :
							state.repositorySearchError[provider] ||
							(state.repositorySearchTruncated[provider] ? 'Server search returned an incomplete list. Narrow the search or use Repository URL.' : '');
						for (const repository of entries.filter(item => item.name.toLowerCase().includes(query.toLowerCase()))) {
							const item = makeButton(repository.name, () => {
								state.selectedRepository[state.provider] = repository.url;
								state.url = repository.url;
								updateDestination();
								render();
							});
							item.classList.toggle('rb-clone-repository-selected', state.selectedRepository[state.provider] === repository.url);
							list.append(item);
						}
						if (!list.childElementCount) {
							const empty = this.element('p', 'rb-clone-empty');
							empty.textContent = state.busy ? 'Loading repositories…' :
								serverResults ? 'No accessible repositories found.' : 'No repositories found.';
							list.append(empty);
						}
						if (query.trim().length < 2 && state.repositoryNextPage[provider]) {
							const loadMore = makeButton(state.repositoryPageBusy[provider] ? 'Loading more…' : 'Load more',
								() => { void loadMoreRepositories(provider); }, false, state.repositoryPageBusy[provider] === true);
							loadMore.classList.add('rb-clone-load-more');
							list.append(loadMore);
						}
						if (state.repositoryPageError[provider] && query.trim().length < 2) {
							const error = this.element('p', 'rb-clone-hint rb-clone-error');
							error.textContent = state.repositoryPageError[provider]!;
							list.append(error);
						}
					};
					renderRepositories(search.value);
					const destinationInput = makeInput(state.destination, 'Clone into', value => { state.destination = value; state.destinationEdited = true; cloneButton.disabled = !validClone(); });
					const destinationRow = this.element('div', 'rb-clone-destination');
					const browse = makeButton('Browse', () => { void (async () => {
						const parent = await this.commands.executeCommand<string | undefined>('rocketbrain.pickCloneDestination');
						if (!closed && parent) { state.parent = parent; state.destinationEdited = false; updateDestination(); destinationInput.value = state.destination; cloneButton.disabled = !validClone(); }
					})().catch(() => setError('Could not choose a destination folder.')); });
					browse.classList.add('rb-clone-browse');
					setBrowseIcon(browse);
					browse.setAttribute('aria-label', 'Choose parent folder');
					destinationRow.append(destinationInput, browse);
					content.append(makeRow('Clone into:', destinationRow));
					const shallow = this.element('label', 'rb-clone-shallow');
					const checkbox = this.element('input', ''); checkbox.type = 'checkbox'; checkbox.checked = state.shallow;
					const depth = makeInput(String(state.depth), 'Commits to clone', value => { state.depth = Number(value); cloneButton.disabled = !validClone(); }, 'number');
					depth.min = '1'; depth.max = '1000000'; depth.disabled = !state.shallow;
					checkbox.addEventListener('change', () => { state.shallow = checkbox.checked; depth.disabled = !state.shallow; cloneButton.disabled = !validClone(); });
					const text = this.element('span', ''); text.textContent = 'Shallow clone with a history truncated to';
					const commits = this.element('span', ''); commits.textContent = 'commits';
					shallow.append(checkbox, text, depth, commits);
					content.append(shallow);
					content.append(makeSubmoduleOption());
					cloneButton.disabled = !validClone();
					actions.append(cloneButton, makeButton('Cancel', finish));
				}
			}
			renderStatus();
		};
		closeButton.addEventListener('click', () => { if (state.stage === 'cloning') void cancelClone(); else finish(); });
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') {
				event.preventDefault(); event.stopPropagation();
				if (state.stage === 'cloning') void cancelClone(); else if (state.stage !== 'opening') finish();
			} else if (event.key === 'Tab') {
				const focusable = [...dialog.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>('button:not([disabled]), input:not([disabled]), select:not([disabled])')];
				const first = focusable[0], last = focusable.at(-1);
				if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
				else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
			}
		});
		render();
		void Promise.all([command('rocketbrain.cloneKnownAccounts'),
			command('rocketbrain.cloneAccountsDetailed')]).then(([result, detailed]) => {
			if (closed || result.status !== 'listed' || !Array.isArray(result.accounts)) return;
			const accounts = result.accounts.filter(account =>
				account && ['github', 'githubEnterprise', 'gitlab'].includes(account.provider) &&
				typeof account.server === 'string' && /^https:\/\//i.test(account.server) &&
				typeof account.accountLabel === 'string' && account.accountLabel.length > 0 &&
				(account.accountId === undefined || /^[a-f0-9]{64}$/.test(account.accountId)));
			for (const account of accounts) {
				const existingIndex = state.knownAccounts.findIndex(existing => sameKnownAccount(existing, account));
				if (existingIndex < 0) {
					state.knownAccounts.push(account);
				} else if (!state.knownAccounts[existingIndex].accountId && account.accountId) {
					state.knownAccounts[existingIndex] = account;
				}
				state.serverByProvider[account.provider] ??= account.server;
				state.selectedAccountIds[account.provider] ??= account.accountId;
			}
			const preferred = detailed.status === 'listed' && Array.isArray(detailed.accounts) ?
				detailed.accounts.find(account => account.defaultForProject === true &&
					typeof account.id === 'string' && /^[a-f0-9]{64}$/.test(account.id)) : undefined;
			if (preferred && !accountSelectionTouched.has(preferred.provider)) {
				const known = state.knownAccounts.find(account => account.provider === preferred.provider &&
					account.server === preferred.server && account.accountId === preferred.id);
				if (known) {
					state.selectedAccountIds[known.provider] = known.accountId;
					state.serverByProvider[known.provider] = known.server;
				}
			}
			if (state.provider !== 'url' && (!state.server || state.server === 'https://gitlab.com') &&
				state.serverByProvider[state.provider] && !state.token)
				state.server = state.serverByProvider[state.provider]!;
			if (state.provider === 'url') {
				for (const [index, provider] of (['github', 'githubEnterprise', 'gitlab'] as const).entries()) {
					const account = tabs.querySelectorAll<HTMLElement>('.rb-clone-account')[index];
					const count = state.knownAccounts.filter(saved => saved.provider === provider).length;
					if (account) account.textContent = count ? `${count} saved account${count === 1 ? '' : 's'}` : 'No accounts';
				}
			} else render();
			if (state.provider !== 'url' && !usingEnterpriseGit() && !connectedAccount(state.provider) && !state.busy &&
				state.knownAccounts.some(account => account.provider === state.provider)) {
				void reloadRepositories(state.provider);
			}
		});
		void this.commands.executeCommand<string | undefined>('rocketbrain.cloneDefaultParent').then(parent => {
			if (closed || !parent) return;
			state.parent = parent;
			updateDestination();
			if (state.stage === 'form') {
				const destination = content.querySelector<HTMLInputElement>('.rb-clone-destination .rb-clone-input');
				if (destination) destination.value = state.destination;
				const clone = actions.querySelector<HTMLButtonElement>('.rb-clone-primary');
				if (clone) clone.disabled = !validClone();
			}
		}).catch(() => { /* The destination can still be chosen manually. */ });
		win?.requestAnimationFrame(() => dialog.querySelector<HTMLElement>('.rb-clone-input, .rb-clone-tab')?.focus());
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

	private toolbarActions(section: ToolbarSection): WorkbenchAction[] {
		return section === 'java' ? this.javaActions : section === 'database' ? this.databaseActions : this.commonActions;
	}

	private normalizeToolbarState(raw: unknown): ToolbarState {
		const state = defaultToolbarState();
		if (!raw || typeof raw !== 'object') return state;
		const saved = raw as Partial<ToolbarState>;
		for (const section of ['java', 'database', 'common'] as const) {
			const labels = saved[section];
			if (!Array.isArray(labels)) continue;
			const valid = new Set(this.toolbarActions(section).map(action => action.label));
			const seen = new Set<string>();
			state[section] = labels.slice(0, 96).filter(label => {
				if (label === toolbarSeparator) return true;
				if (typeof label !== 'string' || !valid.has(label) || seen.has(label)) return false;
				seen.add(label); return true;
			});
		}
		if (saved.icons && typeof saved.icons === 'object' && !Array.isArray(saved.icons)) {
			for (const [id, icon] of Object.entries(saved.icons)) {
				const [section, label] = id.split(':');
				if ((section === 'java' || section === 'database' || section === 'common') &&
					this.toolbarActions(section).some(action => action.label === label) &&
					typeof icon === 'string' && toolbarIconChoices.includes(icon)) state.icons[id] = icon;
			}
		}
		return state;
	}

	private normalizeMainMenuState(saved: unknown): MainMenuState {
		const state: MainMenuState = {};
		if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return state;
		const source = saved as Record<string, unknown>;
		const validKey = (key: unknown): key is string => typeof key === 'string' && key.length <= 256 &&
			(/^(command|submenu):\S+$/.test(key) || /^separator:\d+$/.test(key));
		for (const [section, value] of Object.entries(source).slice(0, 128)) {
			// A mode-dependent action may be absent while this profile starts in the other mode.
			// Retain only inert IDs; the live menu catalog must still supply a real command.
			if (section.length > 160 || !/^[A-Za-z][A-Za-z0-9_.-]*$/.test(section)) continue;
			if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
			const draft = value as Record<string, unknown>;
			if (!Array.isArray(draft.order) || !Array.isArray(draft.hidden)) continue;
			const seen = new Set<string>();
			const order = draft.order.slice(0, 128).filter((key): key is string => {
				if (!validKey(key) || seen.has(key)) return false;
				seen.add(key); return true;
			});
			const hidden = draft.hidden.slice(0, 128).filter((key): key is string =>
				validKey(key) && !key.startsWith(menuSeparatorPrefix) && !seen.has(key));
			const icons: Record<string, string> = {};
			if (draft.icons && typeof draft.icons === 'object' && !Array.isArray(draft.icons)) {
				for (const [key, icon] of Object.entries(draft.icons).slice(0, 128)) {
					if (validKey(key) && key.startsWith('command:') &&
						typeof icon === 'string' && toolbarIconChoices.includes(icon)) icons[key] = icon;
				}
			}
			const titles: Record<string, string> = {};
			if (draft.titles && typeof draft.titles === 'object' && !Array.isArray(draft.titles)) {
				for (const [key, title] of Object.entries(draft.titles).slice(0, 128)) {
					if (validKey(key) && key.startsWith('command:') && typeof title === 'string' &&
						title.length <= 120 && !/[\x00-\x1f\x7f]/.test(title)) titles[key] = title;
				}
			}
			state[section] = { order, hidden: [...new Set(hidden)], icons, titles };
		}
		return state;
	}

	private loadMainMenuState(): MainMenuState {
		try { return this.normalizeMainMenuState(JSON.parse(this.layoutStorage?.getItem(mainMenuStateStorageKey) || 'null')); }
		catch { return {}; }
	}

	private saveMainMenuState(next: MainMenuState): void {
		const normalized = this.normalizeMainMenuState(next);
		if (!this.layoutStorage) throw new Error('Main Menu settings storage is unavailable.');
		this.layoutStorage.setItem(mainMenuStateStorageKey, JSON.stringify(normalized));
		const changed = [...new Set([...Object.keys(this.mainMenuState), ...Object.keys(normalized)])];
		this.mainMenuState = normalized;
		appliedMainMenuState = normalized;
		notifyMainMenuChanged(changed);
	}

	private loadToolbarState(): ToolbarState {
		try { return this.normalizeToolbarState(JSON.parse(this.layoutStorage?.getItem(toolbarStateStorageKey) || 'null')); }
		catch { return defaultToolbarState(); }
	}

	private applyMainMenuPlacementVisuals(): void {
		this.root.classList.toggle('rb-main-menu-hamburger', this.mainMenuPlacement === 'hamburger');
		this.root.classList.toggle('rb-main-menu-merge', this.mainMenuPlacement === 'merge');
		this.root.classList.toggle('rb-main-menu-above', this.mainMenuPlacement === 'above');
		this.syncCompactMenubar();
	}

	private ensureMainMenuVisibility(): void {
		const visibility = this.mainMenuPlacement === 'hamburger' ? 'compact' : 'visible';
		const current = this.configuration.getValue?.<string>('window.menuBarVisibility');
		if (current === visibility || current === undefined) return;
		void this.configuration.updateValue('window.menuBarVisibility', visibility, ConfigurationTarget.USER)
			.then(() => { if (!this.disposed) { this.syncCompactMenubar(); this.layout.layout(); } })
			.catch(error => this.notifications.error(error));
	}

	private syncCompactMenubar(): void {
		if (this.mainMenuPlacement !== 'hamburger' || !this.titleBar) return;
		const left = this.titleBar.querySelector<HTMLElement>(':scope > .titlebar-left');
		const activity = this.layout.getContainer(this.root.ownerDocument.defaultView!, Parts.ACTIVITYBAR_PART);
		const compact = activity?.querySelector<HTMLElement>(':scope > .menubar');
		if (left && compact && compact.parentElement !== left) left.prepend(compact);
	}

	private async saveMainMenuPlacement(value: string): Promise<void> {
		if (value !== 'hamburger' && value !== 'merge' && value !== 'above') {
			throw new Error('Choose a supported main menu placement.');
		}
		if (!this.layoutStorage) throw new Error('Main menu placement storage is unavailable.');
		const previousVisibility = this.configuration.getValue?.<string>('window.menuBarVisibility');
		const visibility = value === 'hamburger' ? 'compact' : 'visible';
		if (previousVisibility !== visibility) {
			await this.configuration.updateValue('window.menuBarVisibility', visibility, ConfigurationTarget.USER);
		}
		try {
			this.layoutStorage.setItem(mainMenuPlacementStorageKey, value);
		} catch (error) {
			if (previousVisibility !== visibility) {
				await this.configuration.updateValue('window.menuBarVisibility', previousVisibility, ConfigurationTarget.USER);
			}
			throw error;
		}
		this.mainMenuPlacement = value;
		this.mainMenuPlacementContext.set(value);
		this.applyMainMenuPlacementVisuals();
		this.layout.layout();
		this.root.ownerDocument.defaultView?.requestAnimationFrame(() => this.syncCompactMenubar());
	}

	private setNavigationBarPlacement(placement: NavigationBarPlacement): void {
		this.navigationBarPlacement = placement;
		this.navigationBarPlacementContext.set(placement);
		try { this.layoutStorage?.setItem(navigationBarPlacementStorageKey, placement); }
		catch { /* The selected placement remains available for this window. */ }
		this.applyNavigationBarPlacement();
	}

	private toggleNavigationBarShowMembers(): void {
		this.navigationBarShowMembers = !this.navigationBarShowMembers;
		this.navigationBarShowMembersContext.set(this.navigationBarShowMembers);
		try { this.layoutStorage?.setItem(navigationBarShowMembersStorageKey, String(this.navigationBarShowMembers)); }
		catch { /* The selected option remains available for this window. */ }
		this.renderNavigationBar();
	}

	private applyNavigationBarPlacement(): void {
		const status = this.layout.getContainer(this.root.ownerDocument.defaultView!, Parts.STATUSBAR_PART);
		const statusLeft = status?.querySelector<HTMLElement>('.left-items') ?? status;
		this.navigationBar.remove();
		if (this.navigationBarPlacement === 'top' && this.titleBar) this.titleBar.append(this.navigationBar);
		else statusLeft?.prepend(this.navigationBar);
		this.syncNavigationBarVisibility();
		this.layout.layout();
	}

	private syncNavigationBarVisibility(): void {
		const java = this.currentMode() === 'java';
		const hasPath = this.navigationBar.children.length > 0;
		const wasTop = this.root.classList.contains('rb-navigation-top');
		this.navigationBar.hidden = !java || !hasPath || this.navigationBarPlacement === 'hidden';
		this.root.classList.toggle('rb-navigation-top', java && hasPath && this.navigationBarPlacement === 'top');
		this.root.classList.toggle('rb-navigation-status', java && hasPath && this.navigationBarPlacement === 'status');
		if (wasTop !== this.root.classList.contains('rb-navigation-top')) this.layout.layout();
	}

	private bindNavigationBarEditor(): void {
		this.navigationBarEditorListener?.dispose();
		this.navigationBarModelListener?.dispose();
		this.navigationBarEditorListener = undefined;
		this.navigationBarModelListener = undefined;
		const editor = this.editors.activeTextEditorControl as ICodeEditor | undefined;
		if (editor && typeof editor.onDidChangeCursorPosition === 'function') {
			this.navigationBarEditorListener = editor.onDidChangeCursorPosition(() => this.renderNavigationBar());
		}
		if (editor && typeof editor.onDidChangeModel === 'function') {
			this.navigationBarModelListener = editor.onDidChangeModel(() => this.renderNavigationBar());
		}
		this.renderNavigationBar();
	}

	private renderNavigationBar(): void {
		const sequence = ++this.navigationBarUpdateSequence;
		const editor = this.editors.activeTextEditorControl as ICodeEditor | undefined;
		const activeResource = this.editors.activeEditor?.resource ?? editor?.getModel?.()?.uri;
		const resource = activeResource && typeof activeResource.path === 'string' ? activeResource : undefined;
		const folders = this.workspace.getWorkspace?.()?.folders ?? [];
		const comparablePath = (uri: URI) => isWindows && uri.scheme === 'file' ? uri.path.toLocaleLowerCase() : uri.path;
		const resourcePath = resource ? comparablePath(resource) : '';
		const folder = resource ? [...folders].filter(candidate => candidate.uri.scheme === resource.scheme &&
			(resourcePath === comparablePath(candidate.uri) ||
				resourcePath.startsWith(comparablePath(candidate.uri).replace(/\/$/, '') + '/')))
			.sort((left, right) => right.uri.path.length - left.uri.path.length)[0] : folders[0];
		const segments: { label: string; kind: string; run: () => void | Promise<void> }[] = [];
		if (folder) segments.push({ label: folder.name, kind: 'project', run: async () => {
			await this.views.openView('rocketbrain.project', true);
			await this.commands.executeCommand('rocketbrain.project.revealUri', folder.uri);
		} });
		if (resource) {
			const relative = folder ? resource.path.slice(folder.uri.path.replace(/\/$/, '').length).replace(/^\//, '') :
				resource.path.replace(/^\//, '');
			const parts = relative.split('/').filter(Boolean);
			for (let index = 0; index < parts.length; index++) {
				const uri = folder ? URI.joinPath(folder.uri, ...parts.slice(0, index + 1)) :
					URI.from({ scheme: resource.scheme, authority: resource.authority ?? '',
						path: '/' + parts.slice(0, index + 1).join('/') });
				const file = index === parts.length - 1;
				segments.push({ label: parts[index], kind: file ? 'file' : 'directory', run: file
					? () => this.editors.openEditor({ resource })
					: async () => {
						await this.views.openView('rocketbrain.project', true);
						await this.commands.executeCommand('rocketbrain.project.revealUri', uri);
					} });
			}
		}
		const appendSegment = (label: string, kind: string, run: () => void | Promise<void>) => {
			if (this.navigationBar.children.length) {
				const separator = this.element('span', 'rb-navigation-separator');
				separator.textContent = '›'; separator.setAttribute('aria-hidden', 'true');
				this.navigationBar.append(separator);
			}
			const button = this.element('button', 'rb-navigation-segment');
			button.setAttribute('type', 'button');
			button.setAttribute('data-kind', kind);
			button.setAttribute('aria-label', `${kind}: ${label}`);
			button.textContent = label;
			button.addEventListener('click', () => { void Promise.resolve(run()).catch(error => this.notifications.error(error)); });
			this.navigationBar.append(button);
		};
		this.navigationBar.replaceChildren();
		for (const segment of segments) appendSegment(segment.label, segment.kind, segment.run);
		this.syncNavigationBarVisibility();
		const caret = editor?.getPosition?.();
		if (!resource || !caret || this.currentMode() !== 'java') return;
		void this.commands.executeCommand<NavigationBarSymbol[]>('vscode.executeDocumentSymbolProvider', resource)
			.then(symbols => {
				if (sequence !== this.navigationBarUpdateSequence || !Array.isArray(symbols)) return;
				const line = caret.lineNumber - 1, column = caret.column - 1;
				const contains = (symbol: NavigationBarSymbol) =>
					(line > symbol.range.start.line || line === symbol.range.start.line && column >= symbol.range.start.character) &&
					(line < symbol.range.end.line || line === symbol.range.end.line && column <= symbol.range.end.character);
				let candidates = symbols;
				while (true) {
					const match = candidates.find(symbol => symbol?.range && contains(symbol));
					if (!match) break;
					if (!this.navigationBarShowMembers && navigationBarMemberKinds.has(match.kind ?? -1)) break;
					const start = match.selectionRange?.start ?? match.range.start;
					appendSegment(match.name, 'symbol', () => {
						const active = this.editors.activeTextEditorControl as ICodeEditor | undefined;
						const position = { lineNumber: start.line + 1, column: start.character + 1 };
						active?.setPosition(position);
						active?.revealPositionInCenter(position);
						active?.focus();
					});
					candidates = match.children ?? [];
				}
			}).catch(() => { /* Path navigation remains available without a symbol provider. */ });
	}

	private navigationBarKeydown(event: KeyboardEvent): void {
		const buttons = Array.from(this.navigationBar.children).filter((child): child is HTMLButtonElement =>
			child instanceof HTMLButtonElement);
		const active = this.navigationBar.ownerDocument.activeElement;
		const index = buttons.indexOf(active as HTMLButtonElement);
		if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
			event.preventDefault();
			buttons[Math.max(0, Math.min(buttons.length - 1, index + (event.key === 'ArrowRight' ? 1 : -1)))]?.focus();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			(this.editors.activeTextEditorControl as ICodeEditor | undefined)?.focus();
		}
	}

	private focusNavigationBar(): boolean {
		if (this.currentMode() !== 'java' || this.navigationBarPlacement === 'hidden') return false;
		if (this.navigationBarPlacement === 'status' && !this.layout.isVisible(Parts.STATUSBAR_PART)) return false;
		const first = Array.from(this.navigationBar.children).find((child): child is HTMLButtonElement =>
			child instanceof HTMLButtonElement);
		first?.focus();
		return !!first;
	}

	private renderToolbar(): void {
		for (const section of ['java', 'database', 'common'] as const) {
			const container = section === 'java' ? this.javaNavigation : section === 'database'
				? this.databaseNavigation : this.utilityNavigation;
			const buttons = this.toolbarButtons.get(section)!;
			const items = this.toolbarState[section].map(label => {
				if (label === toolbarSeparator) {
					const separator = this.element('span', 'rb-workbench-toolbar-separator');
					separator.setAttribute('role', 'separator'); return separator;
				}
				const button = buttons.get(label)!;
				const action = this.toolbarActions(section).find(item => item.label === label)!;
				button.firstElementChild!.className = `codicon codicon-${this.toolbarState.icons[`${section}:${label}`] || action.icon}`;
				return button;
			});
			const more = this.toolbarMoreButtons.get(section);
			if (more) more.hidden = this.toolbarActions(section).every(action => this.toolbarState[section].includes(action.label));
			container.replaceChildren(...items, ...(more ? [more] : []));
		}
	}

	private saveToolbarState(next: ToolbarState): void {
		const normalized = this.normalizeToolbarState(next);
		if (!this.layoutStorage) throw new Error('Toolbar settings storage is unavailable.');
		this.layoutStorage.setItem(toolbarStateStorageKey, JSON.stringify(normalized));
		this.toolbarState = normalized;
		this.renderToolbar();
		this.updateActions();
		this.layout.layout();
	}

	private showToolbarContextMenu(x: number, y: number): void {
		this.closeToolbarMenu?.();
		const menu = this.element('div', 'rb-workbench-toolbar-menu');
		menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Main Toolbar');
		menu.style.left = `${Math.max(0, x)}px`; menu.style.top = `${Math.max(0, y)}px`;
		const addAction = this.element('button', 'rb-workbench-toolbar-menu-item');
		addAction.type = 'button'; addAction.textContent = 'Add Action to Main Toolbar';
		addAction.setAttribute('role', 'menuitem');
		addAction.setAttribute('aria-haspopup', 'menu'); addAction.setAttribute('aria-expanded', 'false');
		const choices = this.element('div', 'rb-workbench-toolbar-menu rb-workbench-toolbar-submenu');
		choices.setAttribute('role', 'menu'); choices.setAttribute('aria-label', 'Add Action to Main Toolbar');
		choices.hidden = true;
		if (x > (this.root.ownerDocument.defaultView?.innerWidth ?? 0) - 440) choices.classList.add('rb-workbench-toolbar-submenu-left');
		const customize = this.element('button', 'rb-workbench-toolbar-menu-item');
		customize.type = 'button'; customize.textContent = 'Customize Toolbar…';
		customize.setAttribute('role', 'menuitem');
		const close = () => {
			menu.remove(); this.root.removeEventListener('pointerdown', outside);
			this.closeToolbarMenu = undefined;
		};
		const outside = (event: PointerEvent) => { if (!menu.contains(event.target as Node)) close(); };
		const showChoices = () => {
			const section = this.currentMode() === 'database' ? 'database' : 'java';
			const available = new Map(this.toolbarActions(section)
				.filter(action => !this.toolbarState[section].includes(action.label))
				.map(action => [action.label, action]));
			choices.replaceChildren();
			for (const label of toolbarPopularLabels[section]) {
				const action = available.get(label);
				if (!action) continue;
				const button = this.element('button', 'rb-workbench-toolbar-menu-item');
				button.type = 'button'; button.textContent = action.label;
				button.setAttribute('role', 'menuitem');
				button.addEventListener('click', () => {
					try {
						this.saveToolbarState({ ...this.toolbarState,
							[section]: [...this.toolbarState[section], action.label] });
						close();
					} catch (error) { this.notifications.error(error); }
				});
				choices.append(button);
			}
			if (!choices.children.length) {
				const empty = this.element('div', 'rb-workbench-toolbar-menu-empty');
				empty.textContent = 'No popular actions available'; choices.append(empty);
			}
			choices.hidden = false; addAction.setAttribute('aria-expanded', 'true');
		};
		addAction.addEventListener('pointerenter', showChoices);
		addAction.addEventListener('click', showChoices);
		addAction.addEventListener('keydown', event => {
			if (event.key === 'ArrowRight') {
				event.preventDefault(); showChoices(); choices.querySelector<HTMLButtonElement>('button')?.focus();
			}
		});
		choices.addEventListener('keydown', event => {
			if (event.key === 'Escape' || event.key === 'ArrowLeft') {
				event.preventDefault(); event.stopPropagation(); choices.hidden = true;
				addAction.setAttribute('aria-expanded', 'false'); addAction.focus();
			}
		});
		customize.addEventListener('click', () => {
			close(); void this.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
		});
		menu.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); close(); } });
		menu.append(addAction, choices, customize); this.root.append(menu);
		this.root.addEventListener('pointerdown', outside);
		this.closeToolbarMenu = close; addAction.focus();
	}

	private showMainGearMenu(): void {
		if (this.closeMainGearMenu) {
			this.closeMainGearMenu();
			return;
		}
		const opener = this.toolbarButtons.get('common')?.get('Settings');
		if (!opener) return;
		const document = opener.ownerDocument;
		const viewport = document.defaultView!;
		const rect = opener.getBoundingClientRect();
		const menu = this.element('div', 'rb-workbench-toolbar-menu rb-main-gear-menu');
		menu.setAttribute('role', 'menu');
		menu.setAttribute('aria-label', 'Settings');
		menu.style.left = `${Math.max(8, Math.min(rect.right - 188, viewport.innerWidth - 188))}px`;
		menu.style.top = `${rect.bottom}px`;
		const settings = this.element('button', 'rb-workbench-toolbar-menu-item');
		settings.type = 'button'; settings.textContent = 'Settings…'; settings.setAttribute('role', 'menuitem');
		const viewMode = this.element('button', 'rb-workbench-toolbar-menu-item');
		viewMode.type = 'button'; viewMode.textContent = 'View Mode…'; viewMode.setAttribute('role', 'menuitem');
		// The original row is observed, but its click destination has not been established.
		viewMode.disabled = true; viewMode.setAttribute('aria-disabled', 'true');
		const close = () => {
			menu.remove();
			document.removeEventListener('pointerdown', outside, true);
			document.removeEventListener('keydown', keydown, true);
			opener.setAttribute('aria-expanded', 'false');
			if (this.closeMainGearMenu === close) this.closeMainGearMenu = undefined;
		};
		const outside = (event: PointerEvent) => {
			if (!menu.contains(event.target as Node) && !opener.contains(event.target as Node)) close();
		};
		const keydown = (event: KeyboardEvent) => {
			if (!menu.contains(document.activeElement)) return;
			if (event.key === 'Escape') {
				event.preventDefault(); event.stopPropagation(); close(); opener.focus();
			} else if (event.key === 'Tab') {
				close();
			} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
				event.preventDefault(); settings.focus();
			}
		};
		settings.addEventListener('click', () => {
			close(); opener.focus();
			void this.commands.executeCommand('rocketbrain.desktop.settingsDialog').catch(error => this.notifications.error(error));
		});
		menu.append(settings, viewMode); this.root.append(menu);
		opener.setAttribute('aria-haspopup', 'menu'); opener.setAttribute('aria-expanded', 'true');
		document.addEventListener('pointerdown', outside, true);
		document.addEventListener('keydown', keydown, true);
		this.closeMainGearMenu = close;
		settings.focus();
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
		if (action.contextMenu) {
			const contextMenu = (event: MouseEvent) => {
				event.preventDefault();
				event.stopPropagation();
				action.contextMenu?.(button, { x: event.clientX, y: event.clientY });
			};
			const contextKey = (event: KeyboardEvent) => {
				if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
				event.preventDefault();
				event.stopPropagation();
				action.contextMenu?.(button);
			};
			button.addEventListener('contextmenu', contextMenu);
			button.addEventListener('keydown', contextKey);
			this.disposables.add({ dispose: () => {
				button.removeEventListener('contextmenu', contextMenu);
				button.removeEventListener('keydown', contextKey);
			} });
		}
		if (action.dragTarget) this.registerToolWindowDrag(button, action.dragTarget);
		action.button = button;
		return button;
	}

	private bindJavaGutterEditor(): void {
		this.javaGutterEditorListener?.dispose();
		this.javaGutterEditorListener = undefined;
		this.javaGutterModelListener?.dispose();
		this.javaGutterModelListener = undefined;
		this.javaGutterDecorations?.clear();
		this.javaGutterDecorations = undefined;
		this.closeJavaGutterMenu?.();
		const editor = this.editors.activeTextEditorControl as ICodeEditor | undefined;
		this.javaGutterEditor = editor;
		if (!editor || typeof editor.onMouseDown !== 'function' || typeof editor.getModel !== 'function' ||
			typeof editor.createDecorationsCollection !== 'function') return;
		this.javaGutterDecorations = editor.createDecorationsCollection();
		this.applyJavaGutterDecorations();
		this.javaGutterModelListener = editor.onDidChangeModel(() => this.applyJavaGutterDecorations());
		this.javaGutterEditorListener = editor.onMouseDown(event => {
			if (this.disposed || this.currentMode() !== 'java' ||
				this.context.getContextKeyValue('isWorkspaceTrusted') !== true ||
				event.target.type !== javaGutterGlyphMargin || !event.event.leftButton ||
				event.event.rightButton || event.target.detail.isAfterLines) return;
			const model = editor.getModel();
			const line = event.target.position?.lineNumber;
			const glyph = event.target.element;
			if (!model || model.uri.scheme !== 'file' || model.getLanguageId() !== 'java' ||
				!line || model.uri.toString() !== javaGutterTargets?.uri ||
				!javaGutterTargets.labels.has(line) ||
				!glyph?.classList.contains('cgmr') || !glyph.classList.contains(javaGutterRunClass)) return;
			event.event.preventDefault();
			this.showJavaGutterMenu({ x: event.event.posx, y: event.event.posy },
				{ uri: model.uri.toString(), line: line - 1, label: javaGutterTargets.labels.get(line)! });
		});
	}

	private applyJavaGutterDecorations(): void {
		const collection = this.javaGutterDecorations;
		if (!collection) return;
		const model = this.javaGutterEditor?.getModel();
		if (this.disposed || this.currentMode() !== 'java' ||
			this.context.getContextKeyValue('isWorkspaceTrusted') !== true ||
			!model || model.uri.scheme !== 'file' || model.getLanguageId() !== 'java' ||
			model.uri.toString() !== javaGutterTargets?.uri) {
			collection.set([]);
			return;
		}
		collection.set([...javaGutterTargets.labels.keys()].map(line => ({
			range: {startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1},
			options: {description: 'Rocketbrain Java main', glyphMarginClassName: javaGutterRunClass,
				glyphMargin: {position: javaGutterRunLane}, zIndex: 1}
		})));
	}

	private showJavaGutterMenu(point: { x: number; y: number }, target: { uri: string; line: number; label: string }): void {
		this.closeJavaGutterMenu?.();
		const document = this.root.ownerDocument;
		const window = document.defaultView!;
		const menu = this.element('div', 'rb-tool-window-context-menu rb-java-gutter-menu');
		menu.setAttribute('role', 'menu');
		menu.setAttribute('aria-label', `${target.label} run options`);
		const close = () => {
			menu.remove();
			document.removeEventListener('pointerdown', outside, true);
			document.removeEventListener('keydown', keydown, true);
			if (this.closeJavaGutterMenu === close) this.closeJavaGutterMenu = undefined;
		};
		const outside = (event: PointerEvent) => { if (!menu.contains(event.target as Node)) close(); };
		const keydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') { event.preventDefault(); close(); }
			else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				const buttons = [...menu.querySelectorAll<HTMLButtonElement>('button')];
				const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
				buttons[(index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
			}
		};
		for (const [label, debug] of [['Run', false], ['Debug', true]] as const) {
			const item = this.element('button', 'rb-tool-window-context-item');
			item.type = 'button';
			item.textContent = `${label} '${target.label}'`;
			item.setAttribute('role', 'menuitem');
			item.addEventListener('click', () => {
				close();
				void this.commands.executeCommand('rocketbrain.java.gutterLaunch',
					{ uri: target.uri, line: target.line, debug }).catch(error => this.notifications.error(error));
			});
			menu.append(item);
		}
		menu.style.left = `${Math.max(8, Math.min(point.x, window.innerWidth - 188))}px`;
		menu.style.top = `${Math.max(8, Math.min(point.y, window.innerHeight - 70))}px`;
		this.root.append(menu);
		document.addEventListener('pointerdown', outside, true);
		document.addEventListener('keydown', keydown, true);
		this.closeJavaGutterMenu = close;
		(menu.firstElementChild as HTMLElement | null)?.focus();
	}

	private installHome(window: Window): void {
		const sidebar = this.layout.getContainer(window, Parts.SIDEBAR_PART);
		const editor = this.layout.getContainer(window, Parts.EDITOR_PART);
		if (!sidebar || !editor) return;
		this.homeSidebar = this.element('section', 'rb-home-sidebar');
		this.homeSidebar.setAttribute('aria-label', 'Projects and Files');
		const projectHeader = this.element('div', 'rb-home-project-header');
		const projectTitle = this.element('h2', 'rb-home-project-title');
		projectTitle.textContent = 'Projects and Files';
		projectHeader.append(projectTitle, this.button({ label: 'All Recent', icon: 'ellipsis', compact: true,
			command: 'workbench.action.openRecent' }));
		const projectActions = this.group('Project actions', 'rb-home-project-actions');
		projectActions.append(
			this.button({ label: 'Open', icon: 'folder-opened', command: 'rocketbrain.java.openProject' }),
			this.button({ label: 'New', icon: 'add', run: () => this.openHomeNew() }),
			this.button({ label: 'Clone Repository', icon: 'repo-clone', run: () => this.openCloneRepository() }),
		);
		const searchRow = this.element('div', 'rb-home-search-row');
		const searchIcon = this.element('span', 'codicon codicon-search');
		searchIcon.setAttribute('aria-hidden', 'true');
		this.homeSearch = this.element('input', 'rb-home-search');
		this.homeSearch.type = 'search';
		this.homeSearch.value = '';
		this.homeSearch.placeholder = 'Search projects';
		this.homeSearch.setAttribute('aria-label', 'Search projects');
		this.homeSearch.addEventListener('input', () => this.renderHomeRecents());
		searchRow.append(searchIcon, this.homeSearch);
		this.homeRecentList = this.element('div', 'rb-home-recent-list');
		const homeSettings = this.group('Home settings', 'rb-home-settings-footer');
		homeSettings.append(
			this.button({ label: 'Plugins', icon: 'extensions',
				run: () => this.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'plugins' }) }),
			this.button({ label: 'Theme', icon: 'color-mode', command: 'workbench.action.selectTheme' }),
		);
		this.homeSidebar.append(projectHeader, projectActions, searchRow, this.homeRecentList);
		sidebar.append(this.homeSidebar);

		this.homeEditor = this.element('section', 'rb-home-editor');
		this.homeEditor.setAttribute('aria-label', 'Home');
		const content = this.element('div', 'rb-home-center');
		const quickActions = this.group('Quick actions', 'rb-home-quick-actions');
		quickActions.append(
			this.button({ label: 'New Markdown File', icon: 'new-file',
				run: () => this.editors.openEditor({ resource: undefined, languageId: 'markdown', options: { pinned: true } }) }),
			this.button({ label: 'Open File', icon: 'go-to-file', command: 'workbench.action.files.openFile' }),
			this.button({ label: 'Open Terminal', icon: 'terminal', command: 'workbench.action.terminal.new' }),
		);
		content.append(quickActions);
		this.homeEditor.append(content, homeSettings);
		editor.append(this.homeEditor);
		this.databaseHomeEditor = this.element('section', 'rb-database-home-editor');
		this.databaseHomeEditor.setAttribute('aria-label', 'Welcome to DataGrip');
		this.databaseHomeEditor.setAttribute('role', 'tabpanel');
		const databaseQuickActions = this.group('Database quick actions', 'rb-database-home-actions');
		const newAgent = this.button({ label: 'New Agent Session', icon: 'comment-discussion', enabled: () => false });
		newAgent.title = 'The DataGrip agent session flow is not implemented.';
		const newDataSource = this.button({ label: 'New Data Source', icon: 'database',
			run: () => this.openDataSourcesAndDrivers({ startAdd: true }) });
		const onlineHelp = this.button({ label: 'Online Help', icon: 'book', enabled: () => false });
		onlineHelp.title = 'Product help for this workflow is not available yet.';
		databaseQuickActions.append(newAgent, newDataSource, onlineHelp);
		const tour = this.element('section', 'rb-database-home-tour');
		const tourTitle = this.element('h2', 'rb-database-home-tour-title');
		tourTitle.textContent = 'Take a Quick Tour';
		const tourDescription = this.element('p', 'rb-database-home-tour-description');
		tourDescription.textContent = 'Explore database objects and query results.';
		const tourButton = this.button({ label: 'Start Tour', icon: 'play', enabled: () => false });
		tourButton.title = 'The guided tour is not implemented.';
		tour.append(tourTitle, tourDescription, tourButton);
		const footer = this.group('Database Home settings', 'rb-database-home-footer');
		const plugins = this.button({ label: 'Plugins', icon: 'extensions',
			run: () => this.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'plugins' }) });
		const theme = this.button({ label: 'Theme', icon: 'color-mode', command: 'workbench.action.selectTheme' });
		const keymap = this.button({ label: 'Keymap', icon: 'keyboard',
			run: () => this.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' }) });
		footer.append(plugins, theme, keymap);
		this.databaseHomeEditor.append(databaseQuickActions, tour, footer);
		editor.append(this.databaseHomeEditor);

		this.updateHomeVisibility();
		this.disposables.add(this.workspaces.onDidChangeRecentlyOpened(() => { void this.refreshHomeRecents(); }));
		const editorChange = this.editors.onDidActiveEditorChange?.(() => this.updateHomeVisibility());
		if (editorChange) this.disposables.add(editorChange);
		void this.refreshHomeRecents();
	}

	private updateHomeVisibility(): void {
		const visible = this.currentMode() === 'java' &&
			!Number(this.context.getContextKeyValue('workspaceFolderCount')) && !this.editors.activeEditor;
		const databaseVisible = this.currentMode() === 'database' && !this.editors.activeEditor;
		if (visible && this.homeSidebarAdjustedWidth === undefined &&
			this.layoutPreferences.get('java') !== 'custom' && this.layout.isVisible(Parts.SIDEBAR_PART)) {
			const size = this.layout.getSize(Parts.SIDEBAR_PART);
			const width = Math.max(280, Math.min(560, Math.round(this.root.getBoundingClientRect().width * 0.325)));
			if (Math.abs(size.width - width) > 2) {
				this.homeSidebarRestoreWidth = size.width;
				this.homeSidebarAdjustedWidth = width;
				this.layout.setSize(Parts.SIDEBAR_PART, { width, height: size.height });
			}
		} else if (!visible && this.homeSidebarAdjustedWidth !== undefined) {
			const size = this.layout.getSize(Parts.SIDEBAR_PART);
			if (Math.abs(size.width - this.homeSidebarAdjustedWidth) <= 2 &&
				this.homeSidebarRestoreWidth !== undefined) {
				this.layout.setSize(Parts.SIDEBAR_PART, { width: this.homeSidebarRestoreWidth, height: size.height });
			}
			this.homeSidebarRestoreWidth = undefined;
			this.homeSidebarAdjustedWidth = undefined;
		}
		if (this.homeSidebar) this.homeSidebar.hidden = !visible;
		if (this.homeEditor) this.homeEditor.hidden = !visible;
		if (this.databaseHomeEditor) this.databaseHomeEditor.hidden = !databaseVisible;
		this.root.classList.toggle('rb-home-visible', visible);
		this.root.classList.toggle('rb-database-home-visible', databaseVisible);
	}

	private async openHomeNew(): Promise<void> {
		if (this.currentMode() !== 'java') return;
		const selected = await this.quickInput.pick([
			{ label: 'Project', command: 'rocketbrain.desktop.newProjectDialog' },
			{ label: 'Spring Project', command: 'rocketbrain.spring.createProject' },
			{ label: 'Blank File', command: 'workbench.action.files.newUntitledFile' },
		], { placeHolder: 'New' });
		if (selected && !this.disposed && this.currentMode() === 'java') {
			await this.commands.executeCommand(selected.command);
		}
	}

	private async refreshHomeRecents(): Promise<void> {
		const refresh = ++this.homeRefresh;
		try {
			const opened = await this.workspaces.getRecentlyOpened();
			if (this.disposed || refresh !== this.homeRefresh) return;
			this.homeRecents = opened.workspaces.slice(0, 50).map(recent => {
				const uri = 'folderUri' in recent ? recent.folderUri : recent.workspace.configPath;
				const path = uri.fsPath || uri.path;
				const name = path.split(/[\\/]/).filter(Boolean).at(-1) || uri.toString();
				return { label: 'label' in recent && typeof recent.label === 'string' && recent.label ? recent.label : name,
					path, uri, remoteAuthority: recent.remoteAuthority, workspaceFile: 'workspace' in recent };
			});
			this.renderHomeRecents();
		} catch {
			if (refresh === this.homeRefresh) {
				this.homeRecents = [];
				this.renderHomeRecents();
			}
		}
	}

	private openRemoteRecentProject(recent: { uri: URI; remoteAuthority?: string; workspaceFile: boolean }): Promise<void> {
		return this.hostService.openWindow([
			recent.workspaceFile ? { workspaceUri: recent.uri } : { folderUri: recent.uri }
		], { remoteAuthority: recent.remoteAuthority || null });
	}

	private async openHomeRecent(recent: { label: string; path: string; uri: URI;
		remoteAuthority?: string; workspaceFile: boolean }): Promise<void> {
		if (recent.remoteAuthority) {
			await this.openRemoteRecentProject(recent);
			return;
		}
		if (recent.uri.scheme !== 'file') {
			await this.commands.executeCommand('workbench.action.openRecent');
			return;
		}
		if (recent.workspaceFile) {
			await this.commands.executeCommand('vscode.openFolder', recent.uri);
			return;
		}
		const first = await this.commands.executeCommand<{ status?: string; root?: string }>(
			'rocketbrain.java.openProject', { uri: recent.uri, origin: 'recent' });
		if (first?.status !== 'missing') return;
		const replacement = await this.commands.executeCommand<{ status?: string; root?: string }>(
			'rocketbrain.java.openProject', { repairMissingRecent: true });
		if (!replacement || !['opened', 'imported'].includes(replacement.status || '') ||
			typeof replacement.root !== 'string') return;
		const newUri = URI.file(replacement.root);
		await this.workspaces.addRecentlyOpened([{ folderUri: newUri, label: recent.label }]);
		const unchanged = isWindows
			? newUri.toString().toLowerCase() === recent.uri.toString().toLowerCase()
			: newUri.toString() === recent.uri.toString();
		if (!unchanged) await this.workspaces.removeRecentlyOpened([recent.uri]);
		await this.refreshHomeRecents();
	}

	private renderHomeRecents(): void {
		const list = this.homeRecentList;
		if (!list) return;
		while (list.firstElementChild) list.firstElementChild.remove();
		const query = this.homeSearch?.value.trim().toLocaleLowerCase() || '';
		const matches = this.homeRecents.filter(recent =>
			`${recent.label} ${recent.path}`.toLocaleLowerCase().includes(query));
		for (const recent of matches) {
			const button = this.element('button', 'rb-home-recent');
			button.type = 'button';
			button.title = recent.remoteAuthority ? `${recent.path} · Open from Recent Projects` : recent.path;
			const label = this.element('span', 'rb-home-recent-name');
			label.textContent = recent.label;
			const path = this.element('span', 'rb-home-recent-path');
			path.textContent = recent.path;
			button.append(label, path);
			button.addEventListener('click', () => {
				button.disabled = true;
				void this.openHomeRecent(recent)
					.catch(error => this.notifications.error(error))
					.finally(() => { button.disabled = false; });
			});
			list.append(button);
		}
		if (!matches.length) {
			const empty = this.element('p', 'rb-home-empty');
			empty.textContent = query ? 'No matching projects' : 'No recent projects';
			list.append(empty);
		}
	}

	private openManualSettingsImport(): boolean {
		if (!this.firstRunComplete || this.firstRunOverlay || this.closeDialog || this.disposed) return false;
		this.manualFirstRunFocus = this.root.ownerDocument.activeElement as HTMLElement | undefined;
		this.installFirstRun(true);
		void this.chooseManualSettingsZip();
		return true;
	}

	private installFirstRun(manual = false): void {
		if (this.firstRunComplete && !manual) return;
		this.firstRunManual = manual;
		this.firstRunMode = this.currentMode();
		this.firstRunOverlay = this.element('div', 'rb-first-run-backdrop');
		this.firstRunOverlay.setAttribute('role', 'dialog');
		this.firstRunOverlay.setAttribute('aria-modal', 'true');
		this.firstRunOverlay.setAttribute('aria-label', 'Import Settings');
		this.firstRunPanel = this.element('div', 'rb-first-run-panel');
		this.firstRunOverlay.append(this.firstRunPanel);
		for (const element of Array.from(this.root.children) as HTMLElement[]) {
			this.firstRunUnderlying.push({ element, inert: element.inert });
			element.inert = true;
		}
		this.firstRunOverlay.addEventListener('keydown', event => {
			if (event.key !== 'Tab' && event.key !== 'Escape') return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (event.key === 'Escape') {
				if (this.firstRunManual) { this.closeFirstRun(); return; }
				if (this.firstRunView === 'jetbrains-preview') this.discardFirstRunJetBrainsPreview();
				if (this.firstRunView === 'vscode-preview') this.discardFirstRunVSCodePreview();
				if (this.firstRunView !== 'choices' && this.firstRunView !== 'vscode-applied' && this.firstRunView !== 'jetbrains-applied') this.renderFirstRun('choices');
				else if (this.firstRunManual) this.closeFirstRun();
				else this.firstRunButtons[0]?.focus();
				return;
			}
			const buttons = this.firstRunButtons;
			if (!buttons.length) return;
			const active = buttons.indexOf(this.root.ownerDocument.activeElement as HTMLButtonElement);
			const next = event.shiftKey
				? (active <= 0 ? buttons.length - 1 : active - 1)
				: (active < 0 || active === buttons.length - 1 ? 0 : active + 1);
			buttons[next].focus();
		});
		this.root.append(this.firstRunOverlay);
		this.renderFirstRun(manual ? 'manual-zip' : 'choices');
	}

	private firstRunButton(label: string, style: string, action: () => void | Promise<void>): HTMLButtonElement {
		const button = this.element('button', `rb-first-run-button ${style}`);
		button.type = 'button';
		button.textContent = label;
		const overlay = this.firstRunOverlay;
		button.addEventListener('click', () => {
			if (this.firstRunOverlay !== overlay) return;
			void Promise.resolve().then(() => {
				if (this.firstRunOverlay === overlay) return action();
			}).catch(error => this.notifications.error(error));
		});
		this.firstRunButtons.push(button);
		return button;
	}

	private async loadFirstRunVSCodeSources(): Promise<void> {
		const overlay = this.firstRunOverlay;
		this.firstRunVSCodePreviewSequence++;
		this.discardFirstRunVSCodePreview();
		this.firstRunVSCodeSources = [];
		this.firstRunVSCodeMessage = 'Looking for a Visual Studio Code settings profile…';
		this.renderFirstRun('vscode');
		try {
			const sources = await this.commands.executeCommand<{ id: string; label: string }[]>(
				'rocketbrain.desktop.settingsImport.sources');
			if (this.firstRunOverlay !== overlay) return;
			this.firstRunVSCodeSources = Array.isArray(sources) ? sources : [];
			this.firstRunVSCodeMessage = this.firstRunVSCodeSources.length
				? 'Choose a profile to review before importing.'
				: 'No Visual Studio Code settings profile was found on this computer.';
		} catch (error) {
			if (this.firstRunOverlay !== overlay) return;
			this.firstRunVSCodeMessage = `Settings could not be inspected: ${String(error)}`;
		}
		if (this.firstRunView === 'vscode') this.renderFirstRun('vscode');
	}

	private async previewFirstRunVSCode(sourceId: string): Promise<void> {
		const overlay = this.firstRunOverlay;
		const sequence = ++this.firstRunVSCodePreviewSequence;
		try {
			const preview = await this.commands.executeCommand<typeof this.firstRunVSCodePreview>(
				'rocketbrain.desktop.settingsImport.preview', sourceId);
			if (this.firstRunOverlay !== overlay || this.firstRunView !== 'vscode' ||
				this.firstRunVSCodePreviewSequence !== sequence) {
				if (typeof preview?.token === 'string') this.cancelFirstRunVSCodePreviewToken(preview.token);
				return;
			}
			if (!preview || !Array.isArray(preview.entries) || typeof preview.token !== 'string') {
				throw new Error('The settings preview was unavailable.');
			}
			this.discardFirstRunVSCodePreview();
			this.firstRunVSCodePreview = preview;
			this.firstRunVSCodeSelected = new Set(preview.entries.filter(entry => entry.changed).map(entry => entry.key));
			this.firstRunVSCodeMessage = '';
			this.renderFirstRun('vscode-preview');
		} catch (error) {
			if (this.firstRunOverlay !== overlay || this.firstRunView !== 'vscode' ||
				this.firstRunVSCodePreviewSequence !== sequence) return;
			this.firstRunVSCodeMessage = `Settings could not be inspected: ${String(error)}`;
			this.renderFirstRun('vscode');
		}
	}

	private async applyFirstRunVSCode(): Promise<void> {
		const overlay = this.firstRunOverlay;
		const preview = this.firstRunVSCodePreview;
		if (!preview || !this.firstRunVSCodeSelected.size) return;
		let result: { count: number } | undefined;
		try {
			result = await this.commands.executeCommand<{ count: number }>(
				'rocketbrain.desktop.settingsImport.apply', preview.token, [...this.firstRunVSCodeSelected]);
		} catch (error) {
			if (this.firstRunOverlay !== overlay || this.firstRunVSCodePreview !== preview ||
				this.firstRunView !== 'vscode-preview') return;
			this.firstRunVSCodeMessage = `Import did not finish: ${String(error)}`;
			this.renderFirstRun('vscode-preview');
			return;
		}
		if (this.firstRunOverlay !== overlay || this.firstRunVSCodePreview !== preview ||
			this.firstRunView !== 'vscode-preview') return;
		this.firstRunVSCodeApplied = { source: preview.source, count: result?.count ?? 0 };
		this.notifications.info(`${this.firstRunVSCodeApplied.count} editor settings imported from ${preview.source}.`);
		this.completeFirstRun();
		if (this.firstRunOverlay === overlay) this.renderFirstRun('vscode-applied');
	}

	private discardFirstRunVSCodePreview(): void {
		const token = this.firstRunVSCodePreview?.token;
		this.firstRunVSCodePreview = undefined;
		this.firstRunVSCodeSelected.clear();
		if (token) this.cancelFirstRunVSCodePreviewToken(token);
	}

	private cancelFirstRunVSCodePreviewToken(token: string): void {
		void Promise.resolve().then(() =>
			this.commands.executeCommand('rocketbrain.desktop.settingsImport.cancel', token))
			.catch(() => undefined);
	}

	private async loadFirstRunJetBrainsSources(): Promise<void> {
		const overlay = this.firstRunOverlay;
		this.firstRunJetBrainsPreviewSequence++;
		this.firstRunJetBrainsSources = [];
		this.firstRunJetBrainsMessage = 'Looking for IntelliJ IDEA and DataGrip settings…';
		this.renderFirstRun('jetbrains');
		try {
			const sources = await this.commands.executeCommand<{ id: string; label: string; older: boolean }[]>(
				'rocketbrain.desktop.jetbrainsCodeStyle.sources');
			if (this.firstRunOverlay !== overlay) return;
			this.firstRunJetBrainsSources = Array.isArray(sources) ? sources : [];
			this.firstRunJetBrainsMessage = this.firstRunJetBrainsSources.length
				? 'Choose an IDE profile to review its supported settings.'
				: 'No IntelliJ IDEA or DataGrip settings profile was found on this computer.';
		} catch (error) {
			if (this.firstRunOverlay !== overlay) return;
			this.firstRunJetBrainsMessage = `Settings could not be inspected: ${String(error)}`;
		}
		if (this.firstRunView === 'jetbrains') this.renderFirstRun('jetbrains');
	}

	private async previewFirstRunJetBrains(command = 'rocketbrain.desktop.jetbrainsCodeStyle.chooseAndPreview', sourceId?: string): Promise<void> {
		const overlay = this.firstRunOverlay;
		const sequence = ++this.firstRunJetBrainsPreviewSequence;
		try {
			const preview = await this.commands.executeCommand<typeof this.firstRunJetBrainsPreview>(
				command, sourceId);
			if (this.firstRunOverlay !== overlay || this.firstRunView !== 'jetbrains' ||
				this.firstRunJetBrainsPreviewSequence !== sequence) {
				if (typeof preview?.token === 'string') this.cancelFirstRunJetBrainsPreviewToken(preview.token);
				return;
			}
			if (!preview) return;
			if (!Array.isArray(preview.entries) || typeof preview.token !== 'string') {
				throw new Error('The code style preview was unavailable.');
			}
			this.firstRunJetBrainsPreview = preview;
			this.firstRunJetBrainsSelected = new Set(preview.entries.filter(entry => entry.changed).map(entry => entry.key));
			this.firstRunJetBrainsMessage = '';
			this.renderFirstRun('jetbrains-preview');
		} catch (error) {
			if (this.firstRunOverlay !== overlay || this.firstRunView !== 'jetbrains' ||
				this.firstRunJetBrainsPreviewSequence !== sequence) return;
			this.firstRunJetBrainsMessage = `Code style could not be inspected: ${String(error)}`;
			this.renderFirstRun('jetbrains');
		}
	}

	private async applyFirstRunJetBrains(): Promise<void> {
		const overlay = this.firstRunOverlay;
		const preview = this.firstRunJetBrainsPreview;
		if (!preview || !this.firstRunJetBrainsSelected.size) return;
		try {
			const result = await this.commands.executeCommand<{ count: number }>(
				'rocketbrain.desktop.jetbrainsCodeStyle.apply', preview.token, [...this.firstRunJetBrainsSelected]);
			if (this.firstRunOverlay !== overlay) return;
			this.firstRunJetBrainsApplied = { source: preview.source, count: result?.count ?? 0 };
			this.notifications.info(`${this.firstRunJetBrainsApplied.count} code style settings imported.`);
			this.completeFirstRun();
			if (this.firstRunOverlay === overlay) this.renderFirstRun('jetbrains-applied');
		} catch (error) {
			if (this.firstRunOverlay !== overlay) return;
			this.firstRunJetBrainsMessage = `Import did not finish: ${String(error)}`;
			this.renderFirstRun('jetbrains-preview');
		}
	}

	private discardFirstRunJetBrainsPreview(): void {
		const token = this.firstRunJetBrainsPreview?.token;
		this.firstRunJetBrainsPreview = undefined;
		this.firstRunJetBrainsSelected.clear();
		if (token) this.cancelFirstRunJetBrainsPreviewToken(token);
	}

	private cancelFirstRunJetBrainsPreviewToken(token: string): void {
		void Promise.resolve().then(() =>
			this.commands.executeCommand('rocketbrain.desktop.jetbrainsCodeStyle.cancel', token))
			.catch(() => undefined);
	}

	private async chooseManualSettingsZip(): Promise<void> {
		const overlay = this.firstRunOverlay;
		const sequence = ++this.manualZipSequence;
		this.discardManualZipPreview();
		this.manualZipMessage = '';
		try {
			const preview = await this.commands.executeCommand<typeof this.manualZipPreview>(
				'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveComponentsAndPreview');
			if (this.firstRunOverlay !== overlay || sequence !== this.manualZipSequence) {
				if (preview?.token) this.cancelFirstRunJetBrainsPreviewToken(preview.token);
				return;
			}
			if (!preview) { this.closeFirstRun(); return; }
			if (typeof preview.token !== 'string' || !Array.isArray(preview.components) ||
				!Array.isArray(preview.entries)) throw new Error('The settings ZIP preview was unavailable.');
			this.manualZipPreview = preview;
			this.manualZipSelected = new Set(preview.components.filter(item => item.supported).map(item => item.id));
			this.renderFirstRun('manual-components');
		} catch (error) {
			if (this.firstRunOverlay !== overlay || sequence !== this.manualZipSequence) return;
			this.manualZipMessage = `Settings ZIP could not be inspected: ${String(error)}`;
			this.renderFirstRun('manual-zip');
		}
	}

	private async applyManualSettingsZip(): Promise<void> {
		const overlay = this.firstRunOverlay;
		const preview = this.manualZipPreview;
		if (!preview || !this.manualZipSelected.size) return;
		try {
			const result = await this.commands.executeCommand<{ count: number; components: string[] }>(
				'rocketbrain.desktop.jetbrainsCodeStyle.applyArchiveComponents',
				preview.token, [...this.manualZipSelected]);
			if (this.firstRunOverlay !== overlay || this.manualZipPreview !== preview) return;
			this.manualZipApplied = { source: preview.source, count: result?.count ?? 0,
				components: result?.components ?? [] };
			this.manualZipPreview = undefined;
			this.manualZipSelected.clear();
			this.manualZipMessage = '';
			this.renderFirstRun('manual-applied');
		} catch (error) {
			if (this.firstRunOverlay !== overlay || this.manualZipPreview !== preview) {
				if (String(error).includes('could not be restored')) this.notifications.error(error);
				return;
			}
			this.manualZipMessage = `Import did not finish: ${String(error)}`;
			this.renderFirstRun('manual-components');
		}
	}

	private discardManualZipPreview(): void {
		const token = this.manualZipPreview?.token;
		this.manualZipPreview = undefined;
		this.manualZipSelected.clear();
		if (token) this.cancelFirstRunJetBrainsPreviewToken(token);
	}

	private renderFirstRun(view: 'choices' | 'jetbrains' | 'jetbrains-preview' | 'jetbrains-applied' | 'vscode' | 'vscode-preview' | 'vscode-applied' | 'other' | 'manual-zip' | 'manual-components' | 'manual-applied'): void {
		const panel = this.firstRunPanel;
		if (!panel) return;
		if (this.firstRunView === 'jetbrains' && view !== 'jetbrains') this.firstRunJetBrainsPreviewSequence++;
		if (this.firstRunView === 'vscode' && view !== 'vscode') this.firstRunVSCodePreviewSequence++;
		this.firstRunView = view;
		panel.classList.toggle('rb-first-run-review', view === 'vscode-preview' || view === 'jetbrains-preview' || view === 'manual-components');
		this.firstRunButtons = [];
		while (panel.firstElementChild) panel.firstElementChild.remove();
		const brand = this.element('div', 'rb-first-run-brand');
		brand.textContent = 'Rocketbrain';
		const main = this.element('div', 'rb-first-run-main');
		const heading = this.element('h1', 'rb-first-run-heading');
		heading.textContent = view === 'manual-components' ? 'Select Components to Import' : 'Import Settings';
		main.append(heading);
		const actions = this.element('div', 'rb-first-run-actions');
		const footer = this.element('div', 'rb-first-run-footer');
		let first: HTMLButtonElement | undefined;
		if (view === 'manual-zip') {
			const detail = this.element('p', 'rb-first-run-detail');
			detail.textContent = 'Select an exported settings ZIP to review its components.';
			main.append(detail);
			if (this.manualZipMessage) {
				const error = this.element('p', 'rb-first-run-detail');
				error.textContent = this.manualZipMessage;
				main.append(error);
			}
			const choose = this.firstRunButton('Choose Settings ZIP…', 'rb-first-run-source', () => this.chooseManualSettingsZip());
			first = choose;
			actions.append(choose, this.firstRunButton('Cancel', 'rb-first-run-link', () => this.closeFirstRun()));
		} else if (view === 'manual-components') {
			const preview = this.manualZipPreview;
			if (preview) {
				const detail = this.element('p', 'rb-first-run-detail');
				detail.textContent = `From ${preview.source}: select the supported components to import.`;
				main.append(detail);
				const list = this.element('div', 'rb-first-run-preview');
				for (const component of preview.components) {
					const selected = this.manualZipSelected.has(component.id);
					const line = this.firstRunButton(`${selected ? '☑' : '☐'} ${component.label}` +
						(component.supported ? '' : ' (unavailable)'), 'rb-first-run-preview-item', () => {
							if (selected) this.manualZipSelected.delete(component.id);
							else this.manualZipSelected.add(component.id);
							this.renderFirstRun('manual-components');
						});
					line.setAttribute('aria-pressed', selected ? 'true' : 'false');
					line.disabled = !component.supported;
					list.append(line);
					const note = this.element('p', 'rb-first-run-detail');
					note.textContent = component.note;
					list.append(note);
				}
				if (!preview.components.length) {
					const empty = this.element('p', 'rb-first-run-detail');
					empty.textContent = 'No settings components were found in this ZIP.';
					list.append(empty);
				}
				main.append(list);
			}
			if (this.manualZipMessage) {
				const error = this.element('p', 'rb-first-run-detail');
				error.textContent = this.manualZipMessage;
				main.append(error);
			}
			const cancel = this.firstRunButton('Cancel', 'rb-first-run-link', () => this.closeFirstRun());
			first = cancel;
			actions.append(cancel, this.firstRunButton('Choose Another ZIP…', 'rb-first-run-link', () => this.chooseManualSettingsZip()));
			if (this.manualZipSelected.size) actions.append(this.firstRunButton('OK', 'rb-first-run-source', () => this.applyManualSettingsZip()));
		} else if (view === 'manual-applied') {
			const detail = this.element('p', 'rb-first-run-detail');
			detail.textContent = `${this.manualZipApplied?.count ?? 0} supported editor settings were imported from ${this.manualZipApplied?.source ?? 'the selected ZIP'}. Other components were not imported. No restart is required for these settings.`;
			main.append(detail);
			const done = this.firstRunButton('Done', 'rb-first-run-source', () => this.closeFirstRun());
			first = done;
			actions.append(done);
		} else if (view === 'choices') {
			const jetbrains = this.firstRunButton('JetBrains IDEs', 'rb-first-run-source', () => this.loadFirstRunJetBrainsSources());
			const vscode = this.firstRunButton('Visual Studio Code', 'rb-first-run-source', () => this.loadFirstRunVSCodeSources());
			first = jetbrains;
			actions.append(jetbrains, vscode,
				this.firstRunButton(this.firstRunManual ? 'Cancel' : 'Skip Import', 'rb-first-run-link', () => this.completeFirstRun()));
			footer.append(this.firstRunButton('Other Options', 'rb-first-run-link', () => this.renderFirstRun('other')));
		} else if (view === 'jetbrains' || view === 'jetbrains-preview') {
			const detail = this.element('p', 'rb-first-run-detail');
			detail.textContent = view === 'jetbrains'
				? 'Choose a detected IDE profile or an exported settings file. Review supported settings before importing.'
				: `From ${this.firstRunJetBrainsPreview?.source ?? 'exported EditorConfig'}: choose which supported preferences to import.`;
			main.append(detail);
			if (view === 'jetbrains') {
				for (const source of this.firstRunJetBrainsSources.filter(item => this.firstRunJetBrainsShowOlder || !item.older)) {
					actions.append(this.firstRunButton(source.label, 'rb-first-run-source', () =>
						this.previewFirstRunJetBrains('rocketbrain.desktop.jetbrainsCodeStyle.previewProfile', source.id)));
				}
				if (this.firstRunJetBrainsSources.some(item => item.older) && !this.firstRunJetBrainsShowOlder) {
					actions.append(this.firstRunButton('Other Options', 'rb-first-run-link', () => {
						this.firstRunJetBrainsShowOlder = true;
						this.renderFirstRun('jetbrains');
					}));
				}
				actions.append(this.firstRunButton('Choose Exported Settings ZIP…', 'rb-first-run-source', () =>
					this.previewFirstRunJetBrains('rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveAndPreview')));
				actions.append(this.firstRunButton('Choose Exported Code Style…', 'rb-first-run-source', () => this.previewFirstRunJetBrains()));
			} else {
				const preview = this.firstRunJetBrainsPreview;
				if (preview) {
					const list = this.element('div', 'rb-first-run-preview');
					for (const entry of preview.entries) {
						const line = this.firstRunButton(`${this.firstRunJetBrainsSelected.has(entry.key) ? '☑' : '☐'} ${entry.label}: ${JSON.stringify(entry.value)}`,
							'rb-first-run-preview-item', () => {
								if (this.firstRunJetBrainsSelected.has(entry.key)) this.firstRunJetBrainsSelected.delete(entry.key);
								else if (entry.changed) this.firstRunJetBrainsSelected.add(entry.key);
								this.renderFirstRun('jetbrains-preview');
							});
						line.setAttribute('aria-pressed', this.firstRunJetBrainsSelected.has(entry.key) ? 'true' : 'false');
						line.disabled = !entry.changed;
						list.append(line);
					}
					if (!preview.entries.length) {
						const empty = this.element('p', 'rb-first-run-detail');
						empty.textContent = 'This export has no supported global preferences to import.';
						list.append(empty);
					}
					main.append(list);
					const note = this.element('p', 'rb-first-run-detail');
					note.textContent = preview.excluded;
					main.append(note);
					if (this.firstRunJetBrainsSelected.size) {
						actions.append(this.firstRunButton('Import Selected Settings', 'rb-first-run-source', () => this.applyFirstRunJetBrains()));
					}
				}
			}
			if (this.firstRunJetBrainsMessage) {
				const error = this.element('p', 'rb-first-run-detail');
				error.textContent = this.firstRunJetBrainsMessage;
				main.append(error);
			}
			const back = this.firstRunButton('Back', 'rb-first-run-link', () => {
				if (view === 'jetbrains-preview') this.discardFirstRunJetBrainsPreview();
				this.renderFirstRun(view === 'jetbrains-preview' ? 'jetbrains' : 'choices');
			});
			first = back;
			actions.prepend(back);
			actions.append(this.firstRunButton(this.firstRunManual ? 'Cancel' : 'Continue without Import', 'rb-first-run-link', () => this.completeFirstRun()));
			this.firstRunButtons = [back, ...this.firstRunButtons.filter(button => button !== back)];
		} else if (view === 'vscode' || view === 'vscode-preview') {
			const detail = this.element('p', 'rb-first-run-detail');
			detail.textContent = view === 'vscode'
				? this.firstRunVSCodeMessage
				: `From ${this.firstRunVSCodePreview?.source ?? 'Visual Studio Code'}: only the editor settings below will be imported.`;
			main.append(detail);
			if (view === 'vscode') {
				for (const source of this.firstRunVSCodeSources) {
					actions.append(this.firstRunButton(source.label, 'rb-first-run-source', () => this.previewFirstRunVSCode(source.id)));
				}
				actions.append(this.firstRunButton('Find Profiles Again', 'rb-first-run-link', () => this.loadFirstRunVSCodeSources()));
			} else {
				const preview = this.firstRunVSCodePreview;
				if (preview) {
					const list = this.element('div', 'rb-first-run-preview');
					for (const entry of preview.entries) {
						const selected = this.firstRunVSCodeSelected.has(entry.key);
						const line = this.firstRunButton(`${selected ? '☑' : '☐'} ${entry.key}: ${JSON.stringify(entry.value)}` +
							(entry.changed ? ` (was ${entry.previous === undefined ? 'unset' : JSON.stringify(entry.previous)})` : ' (already set)'),
							'rb-first-run-preview-item', () => {
								if (selected) this.firstRunVSCodeSelected.delete(entry.key);
								else if (entry.changed) this.firstRunVSCodeSelected.add(entry.key);
								this.renderFirstRun('vscode-preview');
							});
						line.setAttribute('aria-pressed', selected ? 'true' : 'false');
						line.disabled = !entry.changed;
						list.append(line);
					}
					if (!preview.entries.length) {
						const empty = this.element('p', 'rb-first-run-detail');
						empty.textContent = 'This profile has no supported editor settings to import.';
						list.append(empty);
					}
					main.append(list);
					const note = this.element('p', 'rb-first-run-detail');
					note.textContent = preview.excluded;
					main.append(note);
					if (this.firstRunVSCodeSelected.size) {
						actions.append(this.firstRunButton('Import Editor Settings', 'rb-first-run-source', () => this.applyFirstRunVSCode()));
					}
				}
			}
			if (this.firstRunVSCodeMessage && view === 'vscode-preview') {
				const error = this.element('p', 'rb-first-run-detail');
				error.textContent = this.firstRunVSCodeMessage;
				main.append(error);
			}
			const back = this.firstRunButton('Back', 'rb-first-run-link', () => {
				if (view === 'vscode-preview') this.discardFirstRunVSCodePreview();
				this.renderFirstRun(view === 'vscode-preview' ? 'vscode' : 'choices');
			});
			first = back;
			actions.prepend(back);
			actions.append(this.firstRunButton(this.firstRunManual ? 'Cancel' : 'Continue without Import', 'rb-first-run-link', () => this.completeFirstRun()));
			this.firstRunButtons = [back, ...this.firstRunButtons.filter(button => button !== back)];
		} else if (view === 'vscode-applied' || view === 'jetbrains-applied') {
			const applied = this.firstRunJetBrainsApplied ?? this.firstRunVSCodeApplied;
			const detail = this.element('p', 'rb-first-run-detail');
			detail.textContent = view === 'vscode-applied'
				? `${applied?.count ?? 0} editor settings were imported from ${applied?.source ?? 'Visual Studio Code'}. The setup completion choice could not be saved. Retry saving it, or continue this session and choose again after restart.`
				: `${applied?.count ?? 0} code style settings were imported from ${applied?.source ?? 'the selected export'}. The setup completion choice could not be saved. Retry saving it, or continue this session and choose again after restart.`;
			main.append(detail);
			const retry = this.firstRunButton('Retry Save', 'rb-first-run-source', () => this.completeFirstRun());
			first = retry;
			actions.append(retry, this.firstRunButton('Continue This Session', 'rb-first-run-link', () => this.completeFirstRunForSession()));
		} else {
			const detail = this.element('p', 'rb-first-run-detail');
			detail.textContent = 'Configure Rocketbrain manually in Settings. No settings are imported automatically.';
			main.append(detail);
			const back = this.firstRunButton('Back', 'rb-first-run-link', () => this.renderFirstRun('choices'));
			first = back;
			actions.append(back);
			if (view === 'other') {
				actions.append(this.firstRunButton('Open Settings', 'rb-first-run-source', async () => {
					this.completeFirstRun();
					await this.commands.executeCommand('rocketbrain.desktop.settingsDialog');
				}));
			}
			actions.append(this.firstRunButton(this.firstRunManual ? 'Cancel' : 'Continue without Import', 'rb-first-run-link', () => this.completeFirstRun()));
		}
		main.append(actions);
		panel.append(brand, main, footer);
		first?.focus();
	}

	private completeFirstRun(): void {
		if (this.firstRunManual) { this.closeFirstRun(); return; }
		if (this.firstRunComplete) return;
		try {
			if (!this.layoutStorage || !this.firstRunMode) throw new Error('Profile storage is unavailable.');
			this.layoutStorage.setItem(firstRunModeKey(this.firstRunMode), 'true');
		} catch {
			this.notifications.error(this.firstRunVSCodeApplied
				? 'Editor settings were imported, but setup completion could not be saved in this profile.'
				: this.firstRunJetBrainsApplied
					? 'Code style settings were imported, but setup completion could not be saved in this profile.'
					: 'Import Settings choice could not be saved in this profile.');
			return;
		}
		this.finishFirstRun();
	}

	private completeFirstRunForSession(): void {
		if (!this.firstRunMode || (!this.firstRunVSCodeApplied && !this.firstRunJetBrainsApplied)) return;
		this.sessionFirstRunComplete.add(this.firstRunMode);
		this.notifications.info(this.firstRunVSCodeApplied
			? 'Editor settings remain imported. Setup completion was not saved and will be requested after restart.'
			: 'Code style settings remain imported. Setup completion was not saved and will be requested after restart.');
		this.finishFirstRun();
	}

	private finishFirstRun(): void {
		this.firstRunComplete = true;
		this.closeFirstRun();
		this.updateActions();
		this.updateHomeVisibility();
	}

	private closeFirstRun(): void {
		const manualFocus = this.manualFirstRunFocus;
		this.manualZipSequence++;
		this.firstRunJetBrainsPreviewSequence++;
		this.firstRunVSCodePreviewSequence++;
		this.discardManualZipPreview();
		this.discardFirstRunJetBrainsPreview();
		this.discardFirstRunVSCodePreview();
		this.firstRunOverlay?.remove();
		this.firstRunOverlay = undefined;
		this.firstRunPanel = undefined;
		this.firstRunMode = undefined;
		this.firstRunManual = false;
		this.manualFirstRunFocus = undefined;
		this.firstRunButtons = [];
		this.firstRunVSCodeSources = [];
		this.firstRunVSCodeApplied = undefined;
		this.firstRunVSCodeMessage = '';
		this.firstRunJetBrainsPreview = undefined;
		this.firstRunJetBrainsApplied = undefined;
		this.firstRunJetBrainsMessage = '';
		this.firstRunJetBrainsSources = [];
		this.firstRunJetBrainsShowOlder = false;
		this.firstRunJetBrainsSelected.clear();
		this.manualZipApplied = undefined;
		this.manualZipMessage = '';
		this.restoreFirstRunFocus();
		manualFocus?.focus?.();
	}

	private syncFirstRunMode(): void {
		const mode = this.currentMode();
		const complete = this.sessionFirstRunComplete.has(mode) || firstRunCompleted(this.layoutStorage, mode);
		if (this.firstRunManual) {
			if (this.firstRunMode !== mode) this.closeFirstRun();
			this.firstRunComplete = complete;
			if (!complete && !this.firstRunOverlay) this.installFirstRun();
			return;
		}
		if (this.firstRunMode !== mode || complete) this.closeFirstRun();
		this.firstRunComplete = complete;
		if (!complete && !this.firstRunOverlay) this.installFirstRun();
	}

	private restoreFirstRunFocus(): void {
		for (const { element, inert } of this.firstRunUnderlying.splice(0)) element.inert = inert;
	}

	private currentMode(): WorkspaceMode {
		return this.context.getContextKeyValue(modeKey) === 'datagrip' ? 'database' : 'java';
	}

	private installIntentionPreview(): void {
		const originalShow = this.actionWidgets.show;
		const wrappedShow = ((...args: Parameters<IActionWidgetService['show']>) => {
			const editor = this.editors.activeTextEditorControl as ICodeEditor | undefined;
			const model = typeof editor?.getModel === 'function' ? editor.getModel() : undefined;
			if (args[0] !== 'codeActionWidget' || this.currentMode() !== 'java' ||
				!model || typeof model.getLanguageId !== 'function' || model.getLanguageId() !== 'java') {
				return originalShow.apply(this.actionWidgets, args);
			}
			this.intentionContainer = args[5];
			const document = args[5]?.ownerDocument ?? this.root.ownerDocument;
			let activeResolution: CancellationTokenSource | undefined;
			const cancelResolution = () => { activeResolution?.cancel(); activeResolution?.dispose(); activeResolution = undefined; };
			const items = args[2].map(entry => {
				const item = entry.item as IntentionActionItem | undefined;
				const action = item?.action;
				if (!action) return entry;
				return {
					...entry,
					hover: {
						...entry.hover,
						content: () => {
							const loading = !action.edit && !!item?.provider?.resolveCodeAction && !!item.resolve;
							const panel = this.intentionPreviewContent(action, model, document, loading);
							if (loading) {
								cancelResolution();
								const resolution = new CancellationTokenSource();
								activeResolution = resolution;
								void item!.resolve!(resolution.token).then(() => {
									if (resolution.token.isCancellationRequested) return;
									const updated = this.intentionPreviewContent(action, model, document);
									panel.replaceChildren(...Array.from(updated.children));
								}).catch(() => {
									if (resolution.token.isCancellationRequested) return;
									const updated = this.intentionPreviewContent(action, model, document);
									panel.replaceChildren(...Array.from(updated.children));
								}).finally(() => {
									if (activeResolution === resolution) activeResolution = undefined;
									resolution.dispose();
								});
							}
							return panel;
						},
						panelClassName: 'rb-intention-preview',
						alignToParent: true,
					},
				};
			});
			const delegate = {
				...args[3],
				onFocus: (item: unknown) => { cancelResolution(); args[3].onFocus?.(item); },
				onHide: (didCancel?: boolean) => { cancelResolution(); args[3].onHide(didCancel); },
			};
			return originalShow.call(this.actionWidgets, args[0], args[1], items, delegate, args[4], args[5],
				args[6], args[7], { ...args[8], persistentHover: true,
					className: `${args[8]?.className ?? ''} rb-intention-actions`.trim() }, args[9]);
		}) as IActionWidgetService['show'];
		this.actionWidgets.show = wrappedShow;
		const previousToggle = toggleIntentionPreview;
		const toggle = () => {
			if (this.currentMode() !== 'java') return false;
			const findWidget = (element: HTMLElement): HTMLElement | undefined => {
				if (element.classList.contains('actionList')) {
					const parent = element.parentElement;
					return parent?.classList.contains('action-widget') ? parent : parent?.closest('.action-widget') ?? undefined;
				}
				for (const child of Array.from(element.children)) {
					const found = findWidget(child as HTMLElement);
					if (found) return found;
				}
				return undefined;
			};
			const widget = (this.intentionContainer && findWidget(this.intentionContainer)) || findWidget(this.root);
			if (!widget) return false;
			const hidden = widget.classList.contains('rb-intention-preview-hidden');
			widget.classList.toggle('rb-intention-preview-hidden', !hidden);
			return true;
		};
		toggleIntentionPreview = toggle;
		this.disposables.add({ dispose: () => {
			if (this.actionWidgets.show === wrappedShow) this.actionWidgets.show = originalShow;
			if (toggleIntentionPreview === toggle) toggleIntentionPreview = previousToggle;
		} });
	}

	private intentionPreviewContent(action: NonNullable<IntentionActionItem['action']>,
		model: NonNullable<ReturnType<ICodeEditor['getModel']>>, document: Document, loading = false): HTMLElement {
		const panel = document.createElement('div');
		panel.className = 'rb-intention-preview-content';
		const heading = document.createElement('strong');
		heading.textContent = 'Change preview';
		panel.append(heading);
		const note = (value: string) => {
			const paragraph = document.createElement('p');
			paragraph.textContent = value;
			panel.append(paragraph);
		};
		const shorten = (value: string) => value.length > 1200 ? `${value.slice(0, 1200)}\n…` : value;
		const edits = action.edit?.edits ?? [];
		const currentResource = model.uri.toString();
		const localEdits = edits.filter(edit => edit.textEdit && edit.resource?.toString() === currentResource);
		if (localEdits.length === 0) {
			note(loading ? 'Preparing change preview…' : edits.length
				? 'This action changes another file. A local code preview is unavailable.'
				: 'A code preview is unavailable for this action.');
		} else {
			for (const edit of localEdits.slice(0, 3)) {
				const change = edit.textEdit!;
				let before: string;
				try { before = model.getValueInRange(change.range); }
				catch { note('This edit cannot be previewed in the current document.'); continue; }
				const label = document.createElement('div');
				label.className = 'rb-intention-preview-location';
				label.textContent = `Line ${change.range.startLineNumber}`;
				panel.append(label);
				const diff = document.createElement('pre');
				diff.className = 'rb-intention-preview-diff';
				diff.textContent = `Before\n${shorten(before) || '(insertion)'}\n\nAfter\n${shorten(change.text) || '(deletion)'}`;
				panel.append(diff);
			}
			const omitted = edits.length - Math.min(localEdits.length, 3);
			if (omitted > 0) note(`${omitted} additional change${omitted === 1 ? '' : 's'} not shown.`);
		}
		if (action.command) note('Applying this action also runs a command.');
		return panel;
	}

	private updateActions(): void {
		const database = this.currentMode() === 'database';
		this.syncNavigationBarVisibility();
		const hasProject = Number(this.context.getContextKeyValue('workspaceFolderCount')) > 0;
		this.root.dataset.rocketbrainMode = database ? 'database' : 'java';
		this.root.dataset.rocketbrainDatabaseBalloons = database &&
			this.configuration.getValue?.<boolean>('rocketbrain.database.displayBalloonNotifications') === false
			? 'hidden' : 'shown';
		const workspaceName = this.workspace.getWorkspace?.()?.folders?.[0]?.name;
		this.setHeaderLabel(this.projectWidget, workspaceName || (database && this.firstRunComplete ? 'default' :
			database ? 'Database Project' : 'Home'));
		this.branchWidget.hidden = !database && !hasProject;
		this.javaMode.setAttribute('aria-pressed', String(!database));
		this.databaseMode.setAttribute('aria-pressed', String(database));
		this.runConfigurationGroup.hidden = database || !hasProject;
		this.databaseTopTools.hidden = !database || !this.singleToolWindowBar;
		this.runConfigurationWidget.disabled = !workspaceName || this.context.getContextKeyValue('isWorkspaceTrusted') !== true;
		this.javaNavigation.hidden = database || !hasProject;
		for (const element of [this.javaTools, this.javaBottomTools]) element.hidden = database;
		this.javaRightTools.hidden = database || !hasProject || this.toolWindowBarsHidden;
		for (const element of [this.databaseNavigation, this.databaseTools, this.databaseBottomTools]) {
			element.hidden = !database;
		}
		for (const action of [...this.commonActions, ...this.javaActions, ...this.databaseActions]) {
			if (action.button) action.button.disabled = action.enabled?.() === false;
		}
		for (const section of ['java', 'database', 'common'] as const) {
			for (const action of this.toolbarActions(section)) {
				const button = this.toolbarButtons.get(section)?.get(action.label);
				if (button) button.disabled = action.enabled?.() === false;
			}
		}
	}

	private setHeaderLabel(button: HTMLButtonElement, label: string): void {
		button.lastElementChild!.textContent = label;
		button.title = label;
		button.setAttribute('aria-label', label);
	}

	private async openProjectMenu(): Promise<void> {
		const database = this.currentMode() === 'database';
		const selection = await this.quickInput.pick(database ? [
			{ label: 'New Project…', command: 'rocketbrain.db.project.new' },
			{ label: 'Open Project…', command: 'rocketbrain.db.project.open' },
			{ label: 'Recent Projects', command: 'rocketbrain.db.project.recent' },
			{ label: 'Attach Directory…', command: 'rocketbrain.db.project.attachDirectory' },
		] : [
			{ label: 'New Project…', command: 'rocketbrain.desktop.newProjectDialog' },
			{ label: 'Recent Projects', command: 'workbench.action.openRecent' },
			{ label: 'Open Project…', command: 'rocketbrain.java.openProject' },
			{ label: 'Import Project…', command: 'rocketbrain.java.importProject' },
		], { placeHolder: database ? 'Database project' : 'Select or open a project' });
		if (selection) await this.commands.executeCommand(selection.command);
	}

	private async selectRunConfiguration(): Promise<void> {
		const configurations = await this.commands.executeCommand<Array<{ id: string; name: string; type?: string }>>(
			'rocketbrain.java.runConfigDialog.list') ??
			await this.commands.executeCommand<Array<{ id: string; name: string }>>(
				'rocketbrain.java.workbench.listRunConfigurations') ?? [];
		const selection = await this.quickInput.pick([
			{ label: 'Current File', id: null as string | null },
			...configurations.map(configuration => ({ label: configuration.name, id: configuration.id })),
			{ label: 'Edit Configurations…', id: 'edit' },
		], { placeHolder: 'Run configuration' });
		if (!selection) return;
		if (selection.id === 'edit') {
			await this.commands.executeCommand('rocketbrain.desktop.runConfigurationsDialog',
				this.selectedRunConfiguration ? { selectedId: this.selectedRunConfiguration.id } : undefined);
		} else {
			const selectedThroughBridge = await this.commands.executeCommand(
				'rocketbrain.java.runConfigDialog.select', selection.id);
			if (!selectedThroughBridge) await this.commands.executeCommand(
				'rocketbrain.java.workbench.selectRunConfiguration', selection.id);
		}
		await this.refreshHeaderWidgets();
	}

	private async pickRunConfiguration(): Promise<void> {
		if (this.currentMode() !== 'java' || this.disposed || this.context.getContextKeyValue('isWorkspaceTrusted') !== true ||
			Number(this.context.getContextKeyValue('workspaceFolderCount')) < 1) return;
		type Choice = IQuickPickItem & { id: string | null | 'edit' };
		let configurations: { id: string; name: string; type?: string }[];
		try {
			configurations = await this.commands.executeCommand<Array<{ id: string; name: string; type?: string }>>(
				'rocketbrain.java.runConfigDialog.list') ??
				await this.commands.executeCommand<Array<{ id: string; name: string }>>(
					'rocketbrain.java.workbench.listRunConfigurations') ?? [];
		} catch (error) { this.notifications.error(error); return; }
		if (this.disposed || this.currentMode() !== 'java') return;
		const contextFile = this.context.getContextKeyValue('editorLangId') === 'java' &&
			this.context.getContextKeyValue('resourceScheme') === 'file';
		const choices: Choice[] = [
			...(contextFile ? [{ label: 'Current File', id: null }] : []),
			...configurations.map(configuration => ({ label: configuration.name, id: configuration.id })),
			{ label: 'Edit Configurations…', description: '0', id: 'edit' }
		];
		const picker = this.quickInput.createQuickPick<Choice>();
		picker.title = 'Run Configuration';
		picker.placeholder = 'Select a configuration to run · 0 Edit Configurations';
		picker.items = choices;
		picker.matchOnDescription = false;
		picker.activeItems = [choices.find(choice => choice.id === this.selectedRunConfiguration?.id) ?? choices[0]];
		const lifetime = new DisposableStore();
		let settled = false;
		const accept = (choice: Choice | undefined) => {
			if (settled) return;
			settled = true; picker.hide();
			if (!choice || this.disposed || this.currentMode() !== 'java') return;
			void (async () => {
				if (choice.id === 'edit') {
					await this.commands.executeCommand('rocketbrain.desktop.runConfigurationsDialog',
						this.selectedRunConfiguration ? { selectedId: this.selectedRunConfiguration.id } : undefined);
				} else if (choice.id === null) {
					await this.commands.executeCommand('rocketbrain.java.runConfigDialog.select', null);
					this.selectedRunConfiguration = null;
					this.setHeaderLabel(this.runConfigurationWidget, 'Current File');
					if (this.isRunDetachedMode()) await this.openRunDetachedHost();
					else {
						this.dockPanelAtBottom();
						await this.views.openView('rocketbrain.java.runTool');
					}
					await this.commands.executeCommand('rocketbrain.java.runContextConfiguration');
				} else {
					const selected = configurations.find(item => item.id === choice.id);
					const selectedThroughBridge = await this.commands.executeCommand(
						'rocketbrain.java.runConfigDialog.select', choice.id);
					if (!selectedThroughBridge) await this.commands.executeCommand(
						'rocketbrain.java.workbench.selectRunConfiguration', choice.id);
					this.selectedRunConfiguration = { id: choice.id, name: choice.label, type: selected?.type };
					this.setHeaderLabel(this.runConfigurationWidget, choice.label);
					await this.launchJava(false);
				}
			})().catch(error => this.notifications.error(error));
		};
		lifetime.add(picker.onDidAccept(() => accept(picker.selectedItems[0] ?? picker.activeItems[0])));
		lifetime.add(picker.onDidChangeValue(value => {
			if (value === '0') accept(choices.find(choice => choice.id === 'edit'));
		}));
		lifetime.add(picker.onDidHide(() => this.disposables.delete(lifetime)));
		lifetime.add(picker);
		this.disposables.add(lifetime);
		picker.show();
	}

	private openProjectStructure(): void {
		if (this.closeDialog || this.disposed) return;
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-project-structure-dialog');
		dialog.setAttribute('role', 'dialog');
		dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Project Structure');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title'); title.textContent = 'Project Structure';
		const close = this.element('button', 'rb-clone-close');
		close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Close');
		header.append(title, close);
		const body = this.element('div', 'rb-clone-body');
		const navigation = this.element('nav', 'rb-project-structure-navigation');
		navigation.setAttribute('aria-label', 'Project Structure sections');
		const content = this.element('div', 'rb-project-structure-content');
		body.append(navigation, content);
		const footer = this.element('div', 'rb-clone-footer');
		const status = this.element('div', 'rb-clone-status');
		status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
		const actions = this.element('div', 'rb-clone-actions'); footer.append(status, actions);
		dialog.append(header, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		let state: ProjectStructureDialogState | undefined;
		let selectedUri = '', selectedSource = '';
		let selectedLibraryIndex = -1;
		let section: 'project' | 'modules' | 'libraries' | 'facets' | 'artifacts' = 'project';
		let moduleTab: 'Sources' | 'Dependencies' | 'Paths' = 'Sources';
		let pending: { action: 'add' | 'remove'; directory: string; projectUri: string; revision: string } | undefined;
		let closed = false, working = false, error = '', message = '';
		const finish = () => {
			if (closed) return;
			closed = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
		};
		const button = (label: string, onClick: () => void, primary = false) => {
			const control = this.element('button', 'rb-clone-button' + (primary ? ' rb-clone-primary' : ''));
			control.type = 'button'; control.textContent = label; control.addEventListener('click', onClick);
			return control;
		};
		const note = (value: string) => {
			const paragraph = this.element('p', 'rb-project-structure-note'); paragraph.textContent = value; return paragraph;
		};
		const field = (label: string, value: string) => {
			const row = this.element('div', 'rb-project-structure-field');
			const caption = this.element('span', 'rb-project-structure-field-label'); caption.textContent = label;
			const text = this.element('span', 'rb-project-structure-field-value'); text.textContent = value;
			row.append(caption, text); return row;
		};
		const current = () => state?.projects.find(project => project.uri === selectedUri) || state?.projects[0];
		const render = () => {
			navigation.replaceChildren(); content.replaceChildren(); actions.replaceChildren();
			const project = current();
			const treeHeading = this.element('div', 'rb-project-structure-tree-heading');
			treeHeading.textContent = 'Project Settings'; navigation.append(treeHeading);
			for (const [id, label] of [['project', 'Project'], ['modules', 'Modules'],
				['libraries', 'Libraries'], ['facets', 'Facets'], ['artifacts', 'Artifacts']] as const) {
				const row = button(label, () => { section = id; error = ''; render(); });
				row.className = 'rb-project-structure-tree-item' + (section === id ? ' rb-project-structure-selected' : '');
				row.setAttribute('aria-current', section === id ? 'page' : 'false'); navigation.append(row);
			}
			if (section === 'modules') {
				for (const module of state?.projects || []) {
					const row = button(module.name, () => { selectedUri = module.uri; selectedSource = ''; selectedLibraryIndex = -1; render(); });
					row.className = 'rb-project-structure-tree-item rb-project-structure-module' +
						(selectedUri === module.uri ? ' rb-project-structure-selected' : '');
					row.title = module.root; row.disabled = Boolean(pending && pending.projectUri !== module.uri);
					navigation.append(row);
				}
			}
			if (!state) content.append(note(error || 'Loading project structure…'));
			else if (!project) content.append(note(state.problem || 'No Java project is open. Open or import a project, then return here.'));
			else {
				const heading = this.element('h3', 'rb-project-structure-heading');
				heading.textContent = section === 'project' ? 'Project' : section === 'modules' ? project.name :
					section[0].toUpperCase() + section.slice(1); content.append(heading);
				if (section === 'project') {
					content.append(field('Project SDK', project.jdk || 'Not reported by the Java engine'),
						field('Language level', project.languageLevel || 'Not reported by the Java engine'),
						field('Compiler output', project.outputRoots.join(', ') || 'Not reported by the Java engine'));
					content.append(note('These values come from the imported Java project model. Change a Maven or Gradle project in its build files and reimport it.'));
				} else if (section === 'modules') {
					content.append(field('Module', project.root), field('Project model', project.tool));
					const tabs = this.element('div', 'rb-project-structure-tabs');
					for (const name of ['Sources', 'Dependencies', 'Paths'] as const) {
						const tab = button(name, () => { moduleTab = name; render(); });
						tab.className = 'rb-project-structure-tab' + (moduleTab === name ? ' rb-project-structure-selected' : '');
						tab.setAttribute('aria-selected', String(moduleTab === name)); tabs.append(tab);
					}
					content.append(tabs);
					if (moduleTab === 'Sources') {
						const list = this.element('div', 'rb-project-structure-sources');
						for (const root of project.sourceRoots) {
							const row = button(root.name + (root.scope === 'test' ? ' · Test' : root.generated ? ' · Generated' : ''),
								() => { selectedSource = root.path; render(); });
							row.className = 'rb-project-structure-source' + (selectedSource === root.path ? ' rb-project-structure-selected' : '');
							row.title = root.path; row.disabled = root.unavailable; list.append(row);
						}
						content.append(list);
						const controls = this.element('div', 'rb-project-structure-source-actions');
						const add = button('Add Sources Root…', () => { void chooseSourceRoot(); });
						const remove = button('Remove Sources Root', () => {
							if (!selectedSource) return;
							pending = { action: 'remove', directory: selectedSource, projectUri: project.uri, revision: project.revision };
							message = 'Source files will remain on disk.'; render();
						});
						const root = project.sourceRoots.find(item => item.path === selectedSource);
						add.disabled = remove.disabled = !project.editableSources || state.restricted || working;
						remove.disabled = remove.disabled || !root || root.generated || root.scope === 'test';
						controls.append(add, remove); content.append(controls);
						if (!project.editableSources) content.append(note('Build-managed source roots are read only here. Change the Maven or Gradle build file, then reimport.'));
					} else if (moduleTab === 'Dependencies') {
						content.append(field('Module SDK', project.jdk || 'Not reported by the Java engine'));
						const list = this.element('div', 'rb-project-structure-dependencies');
						list.setAttribute('aria-label', 'Observed module dependencies');
						if (!project.libraries.length) list.append(note('No runtime classpath entries were reported by the Java engine.'));
						for (const [index, library] of project.libraries.entries()) {
							const entry = library.kind === 'modulepath' ? 'Module path' : 'Class path';
							const row = button(`${index + 1}. ${library.name} · ${entry}`, () => { selectedLibraryIndex = index; render(); });
							row.className = 'rb-project-structure-dependency' + (selectedLibraryIndex === index ? ' rb-project-structure-selected' : '');
							row.setAttribute('aria-current', selectedLibraryIndex === index ? 'true' : 'false');
							row.title = library.path || library.name; list.append(row);
						}
						content.append(list);
						const selected = project.libraries[selectedLibraryIndex];
						if (selected) content.append(field('Selected entry', selected.name),
							field('Java engine path', selected.path || 'Unavailable in the imported model'),
							field('Entry type', selected.kind === 'modulepath' ? 'Module path' : 'Class path'));
						content.append(note('These are observed runtime classpath entries. Dependency scope and editing are not available from this imported model; change Maven or Gradle dependencies in the build file.'));
					} else content.append(field('Compiler output', project.outputRoots.join(', ') || 'Not reported by the Java engine'));
				} else if (section === 'libraries') {
					content.append(note('Libraries observed in the imported Java model. Edit build-managed dependencies in the build file.'));
					for (const library of project.libraries) content.append(field(library.name, library.path || library.kind || 'Observed library'));
				} else if (section === 'facets') {
					if (!project.facets?.length) content.append(note('No created-source framework metadata is available for this project.'));
					for (const facet of project.facets || []) {
						content.append(field('Framework', facet.name));
						for (const file of facet.files) content.append(field(
							file.kind === 'spring-beans-xml' ? 'Spring XML at import' : 'Java configuration at import',
							file.relative));
						if (facet.scanIncomplete) content.append(note('The framework scan reached its review limit.'));
					}
				} else content.append(note('Artifact configuration is not available in this dialog yet.'));
			}
			if (pending) {
				const staged = this.element('div', 'rb-project-structure-pending');
				staged.append(note(`${pending.action === 'add' ? 'Mark' : 'Unmark'} ${pending.directory} as Sources Root on Apply.`),
					button('Discard Change', () => { pending = undefined; message = ''; render(); }));
				content.append(staged);
			}
			const apply = button('Apply', () => { void applyChange(false); });
			apply.disabled = !pending || working || Boolean(state?.restricted);
			const ok = button('OK', () => { void applyChange(true); }, true);
			ok.disabled = working;
			const cancel = button('Cancel', finish); cancel.disabled = working;
			actions.append(apply, ok, cancel);
			status.textContent = error || state?.problem || (state?.restricted ? 'Trust the workspace to edit source roots.' : message);
			status.classList.toggle('rb-clone-error', Boolean(error || state?.problem));
		};
		const chooseSourceRoot = async () => {
			const project = current(); if (!project || working) return;
			working = true; error = ''; render();
			try {
				const picked = await this.commands.executeCommand<{ directory: string } | null>(
					'rocketbrain.java.projectStructure.pickSourceRoot', { projectUri: project.uri, revision: project.revision });
				if (closed) return;
				if (picked?.directory) { pending = { action: 'add', directory: picked.directory,
					projectUri: project.uri, revision: project.revision }; message = 'Source files will remain on disk.'; }
			} catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
			finally { working = false; if (!closed) render(); }
		};
		const applyChange = async (closeAfter: boolean) => {
			if (closed || working) return;
			if (!pending) { if (closeAfter) finish(); return; }
			working = true; error = ''; render();
			try {
				const result = await this.commands.executeCommand<{ status: string; message?: string; model?: ProjectStructureDialogState }>(
					'rocketbrain.java.projectStructure.apply', pending);
				if (closed) return;
				if (result?.status !== 'applied' || !result.model) {
					pending = undefined; error = result?.message || 'The source root change could not be confirmed. Reopen Project Structure.';
				} else { state = result.model; pending = undefined; selectedSource = ''; message = 'Project structure updated.';
					if (closeAfter) { finish(); return; } }
			} catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
			finally { working = false; if (!closed) render(); }
		};
		this.closeDialog = () => { if (!working) finish(); };
		close.addEventListener('click', () => { if (!working) finish(); });
		backdrop.addEventListener('click', event => { if (event.target === backdrop && !working) finish(); });
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape' && !working) { event.preventDefault(); event.stopPropagation(); finish(); }
			else if (event.key === 'Tab') {
				const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled])')];
				const first = focusable[0], last = focusable.at(-1);
				if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
				else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
			}
		});
		render();
		void this.commands.executeCommand<ProjectStructureDialogState>('rocketbrain.java.projectStructure.open')
			.then(result => {
				if (closed) return;
				if (!result || !Array.isArray(result.projects)) throw Error('Project Structure did not return a Java project model.');
				state = result; selectedUri = result.projects[0]?.uri || ''; render();
				document.defaultView?.requestAnimationFrame(() => navigation.querySelector<HTMLElement>('.rb-project-structure-tree-item')?.focus() || close.focus());
			}).catch(failure => { if (!closed) { error = failure instanceof Error ? failure.message : String(failure); render(); } });
	}

	private openRunConfigurations(options?: { selectedId?: string }): void {
		if (this.closeDialog || this.disposed) return;
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-run-config-dialog');
		dialog.setAttribute('role', 'dialog');
		dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Run/Debug Configurations');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title'); title.textContent = 'Run/Debug Configurations';
		const closeButton = this.element('button', 'rb-clone-close');
		closeButton.type = 'button'; closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close');
		header.append(title, closeButton);
		const body = this.element('div', 'rb-clone-body');
		const sidebar = this.element('div', 'rb-run-config-sidebar');
		const content = this.element('div', 'rb-run-config-content');
		body.append(sidebar, content);
		const footer = this.element('div', 'rb-clone-footer');
		const status = this.element('div', 'rb-clone-status');
		status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
		const actions = this.element('div', 'rb-clone-actions');
		footer.append(status, actions); dialog.append(header, body, footer);
		backdrop.append(dialog); this.root.append(backdrop);
		let state: RunConfigurationDialogState | undefined;
		let closed = false, working = false, error = '', choosingTemplate = false;
		let fields: Record<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> | undefined;
		const finish = () => {
			if (closed) return;
			closed = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
			void this.refreshHeaderWidgets();
		};
		const command = async (action: string, extra: Record<string, unknown> = {}) => {
			if (!state) throw Error('Run configurations are still loading.');
			return this.commands.executeCommand<RunConfigurationDialogState | { closed: true }>(
				'rocketbrain.java.runConfigDialog.action', { sessionId: state.sessionId, action, ...extra });
		};
		const button = (label: string, onClick: () => void, primary = false) => {
			const control = this.element('button', 'rb-clone-button' + (primary ? ' rb-clone-primary' : ''));
			control.type = 'button'; control.textContent = label; control.addEventListener('click', onClick);
			return control;
		};
		const statusMessage = () => {
			const message = error || state?.problem?.message || (state?.lastApply?.partial
				? 'Some changes were applied. Review the remaining edits before continuing.'
				: state?.restricted ? 'Trust this workspace before editing run configurations.' : '');
			status.textContent = message;
			status.classList.toggle('rb-clone-error', Boolean(error || state?.problem));
		};
		const flushFields = async () => {
			if (!state?.selected || !fields) return;
			const selected = state.selected;
			if (['junit', 'testng', 'maven', 'gradle'].includes(selected.type)) {
				const values = ['junit', 'testng'].includes(selected.type)
					? { name: fields.name.value, projectUri: fields.projectUri.value,
						testKind: fields.testKind.value, className: fields.className.value,
						methodName: fields.methodName.value, packageName: fields.packageName.value }
					: { name: fields.name.value, projectUri: fields.projectUri.value, taskName: fields.taskName.value };
				const old = ['junit', 'testng'].includes(selected.type)
					? { name: selected.name, projectUri: selected.projectUri, testKind: selected.testKind,
						className: selected.className, methodName: selected.methodName, packageName: selected.packageName }
					: { name: selected.name, projectUri: selected.projectUri, taskName: selected.taskName };
				if (JSON.stringify(values) !== JSON.stringify(old)) {
					const result = await command('edit', { values });
					if (result && !('closed' in result)) state = { ...result, sessionId: state.sessionId };
				}
				return;
			}
			const values: Record<string, string | string[]> = {
				name: fields.name.value, javaHome: fields.javaHome.value,
				args: fields.args.value.split(/\r?\n/).filter(value => value.length > 0),
				vmArgs: fields.vmArgs.value.split(/\r?\n/).filter(value => value.length > 0),
			};
			if (selected.type !== 'spring-boot' || selected.created) {
				values.projectUri = fields.projectUri.value;
				values.mainClass = fields.mainClass.value;
				values.projectName = fields.projectName.value;
			}
			const old = { name: selected.name, javaHome: selected.javaHome,
				args: selected.args, vmArgs: selected.vmArgs,
				...(selected.type === 'spring-boot' && !selected.created ? {} : { projectUri: selected.projectUri,
					mainClass: selected.mainClass, projectName: selected.projectName }) };
			if (JSON.stringify(values) !== JSON.stringify(old)) {
				const result = await command('edit', { values });
				if (result && !('closed' in result)) state = { ...result, sessionId: state.sessionId };
			}
			if (selected.type === 'spring-boot' && selected.created && fields.springProfiles && fields.springProfileSource) {
				const profiles = fields.springProfiles.value.split(',').map(value => value.trim()).filter(Boolean);
				const profileSource = fields.springProfileSource.value;
				if (JSON.stringify(profiles) !== JSON.stringify(selected.springProfiles) || profileSource !== selected.springProfileSource) {
					const result = await command('setSpringProfiles', { profiles, profileSource });
					if (result && !('closed' in result)) state = { ...result, sessionId: state.sessionId };
				}
			}
		};
		const perform = async (action: string, extra: Record<string, unknown> = {}, flush = true) => {
			if (closed || working || !state) return;
			working = true; error = ''; statusMessage();
			try {
				if (flush) await flushFields();
				const result = await command(action, extra);
				if (closed) return;
				if (result && 'closed' in result) { finish(); return; }
				if (result) state = { ...result, sessionId: state.sessionId };
			} catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
			finally { working = false; if (!closed) render(); }
		};
		const cancel = async () => {
			if (closed || working) return;
			if (state) {
				try { await command('cancel'); }
				catch { /* Closing the local view is still safe if its session expired. */ }
			}
			finish();
		};
		this.closeDialog = () => { void cancel(); };
		const row = (label: string, control: HTMLElement) => {
			const wrapper = this.element('label', 'rb-run-config-field');
			const caption = this.element('span', 'rb-run-config-label'); caption.textContent = label;
			wrapper.append(caption, control); return wrapper;
		};
		const input = (name: string, value: string, tag: 'input' | 'textarea' = 'input') => {
			const control = this.element(tag, 'rb-run-config-input');
			control.value = value || ''; control.setAttribute('aria-label', name);
			return control;
		};
		const showTemplates = async () => {
			if (!state || working || !state.actions.add) return;
			working = true; error = '';
			try { await flushFields(); choosingTemplate = true; }
			catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
			finally {
				working = false; render();
				if (choosingTemplate) document.defaultView?.requestAnimationFrame(() =>
					sidebar.querySelector<HTMLElement>('.rb-run-config-template-chooser button:not([disabled])')?.focus());
			}
		};
		const render = () => {
			sidebar.replaceChildren(); content.replaceChildren(); actions.replaceChildren(); fields = undefined;
			if (!state) { const loading = this.element('p', 'rb-run-config-note'); loading.textContent = 'Loading configurations…'; content.append(loading); statusMessage(); return; }
			const tools = this.element('div', 'rb-run-config-tools');
			const add = button('+', () => { void showTemplates(); });
			add.title = 'Add configuration'; add.setAttribute('aria-label', 'Add configuration'); add.disabled = !state.actions.add;
			const duplicate = button('⧉', () => { void perform('duplicate'); });
			duplicate.title = 'Duplicate'; duplicate.setAttribute('aria-label', 'Duplicate'); duplicate.disabled = !state.selected || state.restricted;
			const remove = button('−', () => { void perform('remove'); });
			remove.title = 'Remove'; remove.setAttribute('aria-label', 'Remove'); remove.disabled = !state.selected || state.restricted;
			duplicate.disabled = !state.selected || Boolean(state.selected.temporary) || state.restricted;
			tools.append(add, duplicate, remove); sidebar.append(tools);
			if (choosingTemplate) {
				const chooser = this.element('div', 'rb-run-config-template-chooser');
				for (const template of state.templates || []) {
					const choice = button(template.label, () => { choosingTemplate = false; void perform('add', { template: template.id }, false); });
					choice.className = 'rb-run-config-tree-item'; choice.disabled = !template.create;
					choice.title = template.reason || template.label; choice.setAttribute('aria-label', `Add ${template.label}`);
					chooser.append(choice);
				}
				sidebar.append(chooser);
			}
			const application = this.element('div', 'rb-run-config-tree-heading'); application.textContent = 'Application'; sidebar.append(application);
			for (const configuration of state.configurations.filter(item => item.type === 'application' && !item.temporary)) {
				const item = button(configuration.name + (configuration.dirty ? ' *' : ''), () => {
					void perform('select', { id: configuration.id });
				});
				item.className = 'rb-run-config-tree-item' + (configuration.id === state.selectedId ? ' rb-run-config-selected' : '');
				item.setAttribute('aria-label', configuration.name);
				sidebar.append(item);
			}
			const spring = state.configurations.filter(item => item.type === 'spring-boot');
			if (spring.length) {
				const springHeading = this.element('div', 'rb-run-config-tree-heading'); springHeading.textContent = 'Spring Boot'; sidebar.append(springHeading);
				for (const configuration of spring) {
					const item = button(configuration.name + (configuration.dirty ? ' *' : ''), () => {
						void perform('select', { id: configuration.id });
					});
					item.className = 'rb-run-config-tree-item' + (configuration.id === state.selectedId ? ' rb-run-config-selected' : '');
					item.setAttribute('aria-label', configuration.name); sidebar.append(item);
				}
			}
			for (const [kind, label] of [['junit', 'JUnit'], ['testng', 'TestNG'],
				['maven', 'Maven'], ['gradle', 'Gradle']] as const) {
				const configured = state.configurations.filter(item => item.type === kind);
				if (!configured.length) continue;
				const group = this.element('div', 'rb-run-config-tree-heading'); group.textContent = label; sidebar.append(group);
				for (const configuration of configured) {
					const item = button(configuration.name + (configuration.dirty ? ' *' : ''), () => {
						void perform('select', { id: configuration.id });
					});
					item.className = 'rb-run-config-tree-item' + (configuration.id === state.selectedId ? ' rb-run-config-selected' : '');
					item.setAttribute('aria-label', configuration.name); sidebar.append(item);
				}
			}
			const temporary = state.configurations.filter(item => item.temporary);
			if (temporary.length) {
				const temporaryHeading = this.element('div', 'rb-run-config-tree-heading'); temporaryHeading.textContent = 'Temporary'; sidebar.append(temporaryHeading);
				for (const configuration of temporary) {
					const item = button(configuration.name, () => { choosingTemplate = false; void perform('select', { id: configuration.id }, false); });
					item.className = 'rb-run-config-tree-item' + (configuration.id === state.selectedId ? ' rb-run-config-selected' : '');
					item.setAttribute('aria-label', `Temporary ${configuration.name}`); sidebar.append(item);
				}
			}
			const selection = state.selected;
			if (selection?.temporary) {
				const heading = this.element('h3', 'rb-run-config-heading'); heading.textContent = `Temporary · ${selection.name}`; content.append(heading);
				const note = this.element('p', 'rb-run-config-note'); note.textContent = `${selection.mainClass} · This configuration is kept only for the current Rocketbrain session.`; content.append(note);
				const save = button('Save configuration', () => { void perform('saveTemporary', {}, false); }, true);
				save.disabled = !state.actions.saveTemporary; content.append(save);
			} else if (selection && ['junit', 'testng', 'maven', 'gradle'].includes(selection.type)) {
				const heading = this.element('h3', 'rb-run-config-heading');
				heading.textContent = selection.type === 'testng' ? 'TestNG' :
					selection.type === 'junit' ? 'JUnit' : selection.type === 'maven' ? 'Maven' : 'Gradle';
				content.append(heading);
				const controls: Record<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> = {};
				const name = input('Name', selection.name) as HTMLInputElement;
				name.disabled = state.restricted; controls.name = name; content.append(row('Name', name));
				const project = this.element('select', 'rb-run-config-input');
				project.setAttribute('aria-label', 'Project'); project.disabled = state.restricted;
				for (const candidate of state.projects.filter(candidate =>
					['junit', 'testng'].includes(selection.type) ? !candidate.buildOnly : candidate.tool === selection.type)) {
					const option = this.element('option', ''); option.value = candidate.uri;
					option.textContent = candidate.name; project.append(option);
				}
				project.value = selection.projectUri; controls.projectUri = project; content.append(row('Project', project));
				if (['junit', 'testng'].includes(selection.type)) {
					const kind = this.element('select', 'rb-run-config-input'); kind.setAttribute('aria-label', 'Test kind');
					for (const [value, label] of [['package', 'All in package'],
						['class', 'Class'], ['method', 'Method']] as const) {
						const option = this.element('option', ''); option.value = value; option.textContent = label; kind.append(option);
					}
					kind.value = selection.testKind; kind.disabled = state.restricted;
					controls.testKind = kind; content.append(row('Test kind', kind));
					for (const [key, label] of [['packageName', 'Package'], ['className', 'Class'],
						['methodName', 'Method']] as const) {
						const field = input(label, selection[key]) as HTMLInputElement;
						field.disabled = state.restricted; controls[key] = field; content.append(row(label, field));
					}
					const note = this.element('p', 'rb-run-config-note');
					note.textContent = selection.type === 'junit'
						? 'Uses the imported project JDK and discovered classpath. Directory, Pattern, Category, Tags and UniqueId are not available here.'
						: 'Uses the imported project JDK and discovered classpath. Pattern, Group and Suite are not available here.';
					content.append(note);
				} else {
					const task = this.element('select', 'rb-run-config-input');
					task.setAttribute('aria-label', selection.type === 'maven' ? 'Run goal' : 'Run task');
					const empty = this.element('option', ''); empty.value = ''; empty.textContent = 'Choose an observed task'; task.append(empty);
					if (selection.taskName && !selection.buildTaskChoices.some(item => item.name === selection.taskName)) {
						const current = this.element('option', ''); current.value = selection.taskName;
						current.textContent = selection.taskName + ' (saved; discover to review)'; task.append(current);
					}
					for (const choice of selection.buildTaskChoices) {
						const option = this.element('option', ''); option.value = choice.name;
						option.textContent = choice.name; task.append(option);
					}
					task.value = selection.taskName; task.disabled = state.restricted;
					controls.taskName = task; content.append(row(selection.type === 'maven' ? 'Run goal' : 'Run task', task));
					const discover = button('Discover tasks and goals', () => { void perform('listBuildTasks'); });
					discover.disabled = state.restricted; content.append(discover);
					const note = this.element('p', 'rb-run-config-note');
					note.textContent = 'Runs one observed task in the imported project. Additional arguments, profiles, remote targets and build-script debugging are not available here.';
					content.append(note);
				}
				fields = controls;
			} else if (selection) {
				const heading = this.element('h3', 'rb-run-config-heading'); heading.textContent = selection.type === 'spring-boot' ? 'Spring Boot' : 'Application';
				content.append(heading);
				const controls: Record<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> = {};
				for (const [name, label, value] of [
					['name', 'Name', selection.name], ['mainClass', 'Main class', selection.mainClass],
					['projectName', 'Module', selection.projectName], ['javaHome', 'JRE', selection.javaHome]
				]) {
					const field = input(label, value); field.disabled = state.restricted || selection.type === 'spring-boot' && !selection.created && (name === 'mainClass' || name === 'projectName');
					controls[name] = field; content.append(row(label, field));
				}
				const project = this.element('select', 'rb-run-config-input');
				project.setAttribute('aria-label', 'Project'); project.disabled = state.restricted || selection.type === 'spring-boot' && !selection.created;
				for (const candidate of state.projects) {
					const option = this.element('option', ''); option.value = candidate.uri;
					option.textContent = candidate.name + (candidate.buildOnly ? ' (build only)' : ''); option.disabled = candidate.buildOnly;
					project.append(option);
				}
				project.value = selection.projectUri; controls.projectUri = project;
					content.insertBefore(row('Project', project), content.children[2] || null);
				for (const [name, label, values] of [
					['args', 'Program arguments (one per line)', selection.args],
					['vmArgs', 'VM options (one per line)', selection.vmArgs]
				] as const) {
					const field = input(label, values.join('\n'), 'textarea'); field.disabled = state.restricted;
					controls[name] = field; content.append(row(label, field));
				}
				fields = controls;
				if (selection.type === 'spring-boot' && selection.created) {
					const profiles = input('Active profiles (comma separated)', selection.springProfiles.join(', '));
					profiles.disabled = state.restricted; controls.springProfiles = profiles;
					content.append(row('Active profiles', profiles));
					const source = this.element('select', 'rb-run-config-input'); source.setAttribute('aria-label', 'Profile source');
					for (const [value, label] of [['environment', 'Environment'], ['jvm', 'VM options'], ['arguments', 'Program arguments']] as const) {
						const option = this.element('option', ''); option.value = value; option.textContent = label; source.append(option);
					}
					source.value = selection.springProfileSource; source.disabled = state.restricted;
					controls.springProfileSource = source; content.append(row('Profile source', source));
				}
				const before = this.element('section', 'rb-run-config-section');
				const beforeHeading = this.element('h4', ''); beforeHeading.textContent = 'Before launch'; before.append(beforeHeading);
				const beforeText = this.element('p', 'rb-run-config-note');
				const currentBefore = selection.beforeLaunch;
				beforeText.textContent = currentBefore?.name ? `${currentBefore.tool || 'Build'} · ${currentBefore.name}` : 'No task selected.';
				before.append(beforeText);
				const beforeChoices = this.element('select', 'rb-run-config-input');
				beforeChoices.setAttribute('aria-label', 'Before launch task');
				const none = this.element('option', ''); none.value = ''; none.textContent = 'None'; beforeChoices.append(none);
				for (const choice of selection.beforeLaunchChoices) {
					const option = this.element('option', ''); option.value = choice.id;
					option.textContent = `${choice.tool} · ${choice.name}`; beforeChoices.append(option);
				}
				beforeChoices.value = selection.beforeLaunchTaskId || '';
				beforeChoices.disabled = state.restricted;
				beforeChoices.addEventListener('change', () => { void perform('setBeforeLaunch', { taskId: beforeChoices.value || null }); });
				const discover = button('Discover build tasks', () => { void perform('listBeforeLaunch'); });
				discover.disabled = state.restricted;
				before.append(beforeChoices, discover); content.append(before);
				const environment = this.element('section', 'rb-run-config-section');
				const environmentHeading = this.element('h4', ''); environmentHeading.textContent = 'Environment variables'; environment.append(environmentHeading);
				const keys = this.element('p', 'rb-run-config-note');
				keys.textContent = selection.environmentKeys.length ? `Saved names: ${selection.environmentKeys.join(', ')}. Values are hidden.` : 'No variables saved.';
				environment.append(keys);
				const editEnvironment = button('Replace values…', () => {
					const editor = this.element('div', 'rb-run-config-environment-editor');
					const pairs: { key: HTMLInputElement; value: HTMLInputElement }[] = [];
					const addPair = () => {
						const pair = this.element('div', 'rb-run-config-environment-pair');
						const key = input('Variable name', '') as HTMLInputElement;
						const value = input('Variable value', '') as HTMLInputElement; value.type = 'password';
						pairs.push({ key, value }); pair.append(key, value); editor.append(pair);
					};
					addPair();
					const addVariable = button('Add variable', addPair);
					const replace = button('Replace all', () => {
						const values: Record<string, string> = Object.create(null);
						for (const pair of pairs) if (pair.key.value.trim()) values[pair.key.value.trim()] = pair.value.value;
						void perform('setEnvironment', { values });
						for (const pair of pairs) pair.value.value = '';
					});
					editor.append(addVariable, replace); environment.append(editor); editEnvironment.disabled = true;
				});
				editEnvironment.disabled = state.restricted; environment.append(editEnvironment); content.append(environment);
			} else {
				const empty = this.element('p', 'rb-run-config-note'); empty.textContent = 'Select a configuration or add one from a template.'; content.append(empty);
			}
			const run = button('Run', () => { void perform('run', { debug: false }); }, true);
			const debug = button('Debug', () => { void perform('run', { debug: true }); });
			const apply = button('Apply', () => { void perform('apply'); });
			const ok = button('OK', () => { void perform('ok'); }, true);
			const cancelButton = button('Cancel', () => { void cancel(); });
			run.disabled = !state.actions.run; debug.disabled = !state.actions.debug;
			apply.disabled = ok.disabled = state.restricted;
			actions.append(run, debug, apply, ok, cancelButton); statusMessage();
		};
		closeButton.addEventListener('click', () => { void cancel(); });
		dialog.addEventListener('keydown', event => {
			if (event.altKey && event.key === 'Insert' && state?.actions.add) {
				event.preventDefault(); event.stopPropagation(); void showTemplates();
			} else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (choosingTemplate) { choosingTemplate = false; render(); } else void cancel(); }
			else if (event.key === 'Tab') {
				const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')];
				const first = focusable[0], last = focusable.at(-1);
				if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
				else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
			}
		});
		render();
		void this.commands.executeCommand<RunConfigurationDialogState>('rocketbrain.java.runConfigDialog.open', options)
			.then(result => {
				if (closed) {
					if (result?.sessionId) void this.commands.executeCommand('rocketbrain.java.runConfigDialog.action',
						{ sessionId: result.sessionId, action: 'cancel' }).catch(() => {});
					return;
				}
				if (!result?.sessionId) throw Error('Run configuration dialog did not return a session.');
				state = result; render();
				document.defaultView?.requestAnimationFrame(() => sidebar.querySelector<HTMLElement>('.rb-run-config-tree-item')?.focus() || closeButton.focus());
			})
			.catch(failure => { if (!closed) { error = failure instanceof Error ? failure.message : String(failure); render(); } });
	}

	private async refreshHeaderWidgets(): Promise<void> {
		const ticket = ++this.headerRefresh;
		try {
			const canReadRun = this.currentMode() === 'java' && this.context.getContextKeyValue('isWorkspaceTrusted') === true &&
				Number(this.context.getContextKeyValue('workspaceFolderCount')) > 0;
			const [branch, selected] = await Promise.all([
				this.commands.executeCommand<{ label?: string; available?: boolean }>('rocketbrain.desktop.gitBranch'),
				canReadRun ? (async () => await this.commands.executeCommand<{ id: string; name: string; type?: string } | null>(
					'rocketbrain.java.runConfigDialog.selected') ??
					await this.commands.executeCommand<{ id: string; name: string } | null>(
						'rocketbrain.java.workbench.getSelectedRunConfiguration'))() : Promise.resolve(null),
			]);
			if (this.disposed || ticket !== this.headerRefresh) return;
			this.setHeaderLabel(this.branchWidget, branch?.label || 'Version Control');
			this.branchWidget.disabled = branch?.available === false;
			this.selectedRunConfiguration = selected ?? null;
			this.setHeaderLabel(this.runConfigurationWidget, selected?.name || 'Current File');
		} catch { /* Built-in extensions can still be activating. */ }
	}

	private async switchMode(mode: WorkspaceMode): Promise<void> {
		await this.exitFocusViewMode();
		await this.commands.executeCommand(mode === 'database' ? 'rocketbrain.mode.datagrip' : 'rocketbrain.mode.intellij');
		this.scheduleLayout();
	}

	private fileColorsStorageKey(): string | undefined {
		const workspace = this.workspace.getWorkspace();
		const parts = workspace.folders.map(folder => {
			const uri = folder.uri;
			return `${uri.scheme}:${uri.authority || ''}:${uri.path}`;
		}).sort();
		if (!parts.length) return undefined;
		const identity = typeof workspace.id === 'string' && workspace.id ? workspace.id : parts.join('|');
		return `rocketbrain.workbench.fileColors.v1:${identity}`;
	}

	private savedFileColors(): FileColorsState {
		const key = this.fileColorsStorageKey();
		if (!key) return defaultFileColors();
		try { return readFileColors(this.layoutStorage?.getItem(key)); }
		catch { return defaultFileColors(); }
	}

	private attachedRelativeFile(resource: URI): string | undefined {
		if (resource.scheme !== 'file') return undefined;
		const target = isWindows ? resource.path.toLowerCase() : resource.path;
		for (const folder of this.workspace.getWorkspace().folders) {
			if (folder.uri.scheme !== resource.scheme || folder.uri.authority !== resource.authority) continue;
			const base = folder.uri.path.replace(/\/$/u, '');
			const compare = isWindows ? base.toLowerCase() : base;
			if (target.startsWith(compare + '/')) return resource.path.slice(base.length + 1).replace(/\\/gu, '/');
		}
		return undefined;
	}

	private async refreshFileColoredTab(): Promise<void> {
		const generation = ++this.fileColorGeneration;
		const previous = this.fileColoredTab;
		this.fileColoredTab = undefined;
		if (previous && previous.element.style.backgroundColor === previous.applied) {
			previous.element.style.backgroundColor = previous.before;
		}
		if (this.disposed || this.currentMode() !== 'database') return;
		const state = this.savedFileColors();
		if (!state.enabled || !state.editorTabs || !state.associations.length) return;
		const resource = this.editors.activeEditor?.resource;
		if (!resource) return;
		const relativePath = this.attachedRelativeFile(resource);
		if (!relativePath) return;
		let revision: number | undefined;
		let existingScopeIds: Set<string> | undefined;
		if (state.associations.some(item => item.scopeId !== 'files')) {
			try {
				const snapshot = await this.commands.executeCommand<{ revision?: number; scopes?: { id?: string }[] }>('rocketbrain.db.fileScopesState');
				if (typeof snapshot?.revision !== 'number' || !Number.isSafeInteger(snapshot.revision) ||
					snapshot.revision < 0 || !Array.isArray(snapshot.scopes)) return;
				revision = snapshot.revision;
				existingScopeIds = new Set(snapshot.scopes.map(scope => scope.id).filter((id): id is string => typeof id === 'string'));
			} catch { return; }
		}
		let color: string | undefined;
		for (const item of state.associations) {
			if (item.scopeId === 'files') { color = item.color; continue; }
			if (!existingScopeIds?.has(item.scopeId)) continue;
			let matches: boolean | undefined;
			try { matches = await this.commands.executeCommand<boolean | undefined>('rocketbrain.db.fileScopeMatches',
				{ scopeId: item.scopeId, relativePath, expectedRevision: revision }); }
			catch { return; }
			if (matches === undefined) return;
			if (matches) color = item.color;
		}
		if (!color || this.disposed || generation !== this.fileColorGeneration ||
			this.currentMode() !== 'database' || this.editors.activeEditor?.resource !== resource) return;
		const tabs = Array.from(this.root.querySelectorAll<HTMLElement>(
			'.part.editor .editor-group-container .tabs-container .tab.active'));
		const activeGroup = tabs.filter(tab => tab.closest('.editor-group-container')?.classList.contains('active'));
		const tab = activeGroup.length === 1 ? activeGroup[0] : tabs.length === 1 ? tabs[0] : undefined;
		if (!tab) return;
		this.fileColoredTab = { element: tab, before: tab.style.backgroundColor, applied: color };
		tab.style.backgroundColor = color;
	}

	private configuredQueryResultsLocation(): string {
		const value = this.configuration.getValue?.<string>('rocketbrain.database.showResultsIn');
		return value === 'services' || value === 'editor' ? value : 'databaseOutput';
	}

	private resultToolWindowViewMode(): 'dock-pinned' | 'window' {
		return this.configuration.getValue?.<string>('rocketbrain.database.resultToolWindowViewMode') === 'window'
			? 'window' : 'dock-pinned';
	}

	private async setResultToolWindowViewMode(mode: 'dock-pinned' | 'window'): Promise<void> {
		if (mode === this.resultToolWindowViewMode()) return;
		if (mode === 'window' && this.configuredQueryResultsLocation() === 'editor') {
			throw new Error('Choose Services or Database Output for Show results in before setting Window view mode.');
		}
		await this.extensions.activateByEvent('onView:rocketbrain.results');
		if (mode === 'window' && await this.commands.executeCommand<boolean>('rocketbrain.results.canOpenWindow') === false) {
			throw new Error('Finish the current table edit or reduce its draft before moving results to Window view mode.');
		}
		await this.configuration.updateValue('rocketbrain.database.resultToolWindowViewMode', mode, ConfigurationTarget.USER);
		if (mode === 'window') {
			try {
				if (await this.commands.executeCommand('rocketbrain.results.openWindow') !== true) {
					throw new Error('The result window could not be opened.');
				}
			} catch (error) {
				await this.configuration.updateValue('rocketbrain.database.resultToolWindowViewMode', 'dock-pinned', ConfigurationTarget.USER);
				throw error;
			}
		} else {
			await this.commands.executeCommand('rocketbrain.results.closeWindow');
			await this.views.openView('rocketbrain.results', true);
		}
		this.updateToolButtons();
	}

	private async openResultsWindow(value: unknown): Promise<{ script: string; style: string; cspSource: string } | false> {
		if (this.disposed || this.resultToolWindowViewMode() !== 'window' ||
			this.configuredQueryResultsLocation() === 'editor' || !value || typeof value !== 'object') return false;
		const request = value as { token?: unknown; extensionRoot?: unknown; focus?: unknown };
		if (typeof request.token !== 'string' || !/^[a-f0-9]{64}$/.test(request.token) ||
			typeof request.extensionRoot !== 'string') return false;
		const root = URI.parse(request.extensionRoot);
		if (root.scheme !== 'file' || !root.fsPath) return false;
		const resource = (name: string) => {
			const uri = URI.joinPath(root, 'dist', name);
			return URI.from({ scheme: 'https', authority: `${uri.scheme}+.vscode-resource.vscode-cdn.net`, path: uri.path }).toString();
		};
		const current = this.resultsWindowHost;
		if (current) {
			if (current.token !== request.token) return false;
			if (request.focus === true) current.focusOnReady = true;
			if (request.focus === true) { current.auxiliary.window.focus(); current.webview.focus(); }
			return { script: resource('results.js'), style: resource('results.css'), cspSource: "'self' https://*.vscode-cdn.net" };
		}
		const ownerWindow = this.root.ownerDocument.defaultView!;
		const auxiliary = await this.auxiliaryWindows.open({
			bounds: { width: Math.max(500, Math.min(980, (ownerWindow.screen?.availWidth ?? ownerWindow.innerWidth) - 100)),
				height: Math.max(300, Math.min(650, (ownerWindow.screen?.availHeight ?? ownerWindow.innerHeight) - 100)) },
			compact: true, nativeTitlebar: true,
		});
		const listeners = new DisposableStore();
		try {
			const document = this.root.ownerDocument;
			const shell = document.createElement('section');
			shell.className = 'rb-results-window-shell';
			shell.setAttribute('aria-label', 'Database Output');
			shell.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;background:var(--vscode-editor-background);';
			const title = document.createElement('header');
			title.textContent = 'Database Output';
			title.style.cssText = 'height:32px;box-sizing:border-box;padding:7px 12px;border-bottom:1px solid var(--vscode-panel-border);font-weight:600;';
			const body = document.createElement('div');
			body.style.cssText = 'position:relative;flex:1;min-height:0;';
			shell.append(title, body);
			auxiliary.container.append(shell);
			const webview = this.webviews.createWebviewOverlay({
				providedViewType: 'rocketbrain.results', title: 'Database Output',
				options: { retainContextWhenHidden: true },
				contentOptions: { allowScripts: true, localResourceRoots: [URI.joinPath(root, 'dist')] },
				extension: undefined,
			});
			webview.claim(this, auxiliary.window, undefined);
			webview.setAnchorElement(body, shell);
			const host: ResultsWindowHost = { token: request.token, focusOnReady: request.focus === true,
				auxiliary, webview, listeners, root: shell };
			this.resultsWindowHost = host;
			listeners.add(webview.onMessage(event => {
				if (event.message?.type === 'ready') {
					// Keep the result webview in one visible host. The extension retains grid drafts.
					this.views.closeView('rocketbrain.results');
					if (host.focusOnReady) { host.auxiliary.window.focus(); host.webview.focus(); }
					else {
						const editor = this.editors.activeTextEditorControl as ICodeEditor | undefined;
						if (editor?.getModel()?.getLanguageId() === 'sql') {
							ownerWindow.focus?.(); editor.focus();
						}
					}
				}
				void this.commands.executeCommand('rocketbrain.results.windowMessage',
					{ token: host.token, message: event.message });
			}));
			const closed = () => { void this.closeResultsWindow(host.token); };
			listeners.add(auxiliary.onBeforeUnload(closed));
			listeners.add(auxiliary.onUnload(closed));
			await auxiliary.whenStylesHaveLoaded;
			if (request.focus === true) { auxiliary.window.focus(); webview.focus(); }
			else ownerWindow.focus?.();
			return { script: resource('results.js'), style: resource('results.css'), cspSource: "'self' https://*.vscode-cdn.net" };
		} catch (error) {
			listeners.dispose(); auxiliary.dispose();
			throw error;
		}
	}

	private closeResultsWindow(token: unknown): boolean {
		const host = this.resultsWindowHost;
		if (!host || host.token !== token) return false;
		this.resultsWindowHost = undefined;
		host.listeners.dispose();
		host.webview.release(this);
		host.webview.dispose();
		host.root.remove();
		host.auxiliary.dispose();
		void this.commands.executeCommand('rocketbrain.results.windowClosed', host.token);
		this.updateToolButtons();
		return true;
	}

	private inlineResultKey(resultId: unknown): number | 'legacy' | undefined {
		return resultId === undefined || resultId === 'legacy' ? 'legacy' :
			Number.isSafeInteger(resultId) && Number(resultId) > 0 ? Number(resultId) : undefined;
	}

	private inlineResultSlot(resultId: unknown) {
		const key = this.inlineResultKey(resultId);
		return key === undefined ? undefined : this.inlineResultSlots.get(key);
	}

	private hideInlineResults(resultId?: unknown): boolean {
		if (resultId === undefined) {
			let hidden = false;
			for (const key of this.inlineResultSlots.keys()) hidden = this.hideInlineResults(key) || hidden;
			return hidden;
		}
		const slot = this.inlineResultSlot(resultId);
		const zone = slot?.zone;
		if (!slot || !zone) return false;
		slot.zone = undefined;
		zone.modelChanged.dispose();
		zone.contentChanged.dispose();
		zone.editor.changeViewZones(accessor => accessor.removeZone(zone.id));
		slot.webview.container.style.display = 'none';
		return true;
	}

	private disposeInlineResult(resultId: unknown): boolean {
		const key = this.inlineResultKey(resultId);
		const slot = key === undefined ? undefined : this.inlineResultSlots.get(key);
		if (!slot || key === undefined) return false;
		this.hideInlineResults(key);
		slot.messageListener.dispose();
		slot.webview.release(this);
		slot.webview.dispose();
		this.inlineResultSlots.delete(key);
		if (this.activeInlineResult === key) this.activeInlineResult = this.inlineResultSlots.keys().next().value ?? 'legacy';
		return true;
	}

	private openInlineResults(value: unknown): { script: string; style: string; cspSource: string } | false {
		if (this.disposed || this.configuredQueryResultsLocation() !== 'editor' || !value || typeof value !== 'object') return false;
		const request = value as { uri?: unknown; afterLineNumber?: unknown; extensionRoot?: unknown; token?: unknown; resultId?: unknown };
		if (typeof request.uri !== 'string' || typeof request.extensionRoot !== 'string' ||
			!Number.isSafeInteger(request.afterLineNumber) || Number(request.afterLineNumber) < 1 ||
			typeof request.token !== 'string' || !/^[a-f0-9]{64}$/.test(request.token)) return false;
		const key = this.inlineResultKey(request.resultId);
		if (key === undefined) return false;
		const editor = this.editors.activeTextEditorControl as ICodeEditor | undefined;
		const model = editor?.getModel();
		if (!editor || !model || model.uri.toString() !== request.uri || model.getLanguageId() !== 'sql') return false;
		const editorDom = editor.getDomNode();
		const targetWindow = editorDom?.ownerDocument.defaultView as CodeWindow | null;
		if (!editorDom || !targetWindow || [...this.inlineResultSlots.values()].some(slot => slot.targetWindow !== targetWindow)) return false;
		const root = URI.parse(request.extensionRoot);
		if (root.scheme !== 'file' || !root.fsPath) return false;
		const extensionResource = (name: string) => {
			const resource = URI.joinPath(root, 'dist', name);
			return URI.from({ scheme: 'https', authority: `${resource.scheme}+.vscode-resource.vscode-cdn.net`, path: resource.path }).toString();
		};
		let slot = this.inlineResultSlots.get(key);
		if (!slot) {
			const webview = this.webviews.createWebviewOverlay({
				providedViewType: 'rocketbrain.inlineResults', title: 'Query Results',
				options: { retainContextWhenHidden: true },
				contentOptions: { allowScripts: true, localResourceRoots: [URI.joinPath(root, 'dist')] },
				extension: undefined,
			});
			webview.claim(this, targetWindow, undefined);
			const messageListener = webview.onMessage(event => {
				void this.commands.executeCommand('rocketbrain.results.inlineMessage',
					{ token: this.inlineResultSlots.get(key)?.token, ...(key !== 'legacy' && { resultId: key }), message: event.message });
			});
			slot = { webview, targetWindow, token: request.token, messageListener };
			this.inlineResultSlots.set(key, slot);
		}
		slot.token = request.token;
		this.activeInlineResult = key;
		this.hideInlineResults(key);
		const domNode = editorDom.ownerDocument.createElement('div');
		domNode.className = 'rb-inline-results-zone';
		domNode.style.cssText = 'height: 360px; width: 100%;';
		const zone: IViewZone = { afterLineNumber: Math.min(model.getLineCount(), Number(request.afterLineNumber)),
			heightInPx: 360, domNode };
		let id = '';
		editor.changeViewZones(accessor => { id = accessor.addZone(zone); });
		const invalidate = () => this.hideInlineResults(key);
		slot.zone = { editor, id, uri: request.uri, domNode,
			modelChanged: editor.onDidChangeModel(invalidate),
			contentChanged: model.onDidChangeContent(event => {
				const oldLine = zone.afterLineNumber;
				let shift = 0;
				for (const change of event.changes) {
					if (change.range.endLineNumber > oldLine) continue;
					const insertedLines = (change.text.match(/\n/g) || []).length;
					shift += insertedLines - (change.range.endLineNumber - change.range.startLineNumber);
				}
				zone.afterLineNumber = Math.max(1, Math.min(model.getLineCount(), oldLine + shift));
				editor.changeViewZones(accessor => accessor.layoutZone(id));
			}) };
		slot.webview.container.style.display = '';
		slot.webview.setAnchorElement(domNode, editorDom);
		return { script: extensionResource('results.js'), style: extensionResource('results.css'),
			cspSource: "'self' https://*.vscode-cdn.net" };
	}

	private placeQueryResults(location: unknown): boolean {
		if (location === 'editor') location = 'databaseOutput';
		if (location !== 'services' && location !== 'databaseOutput') return false;
		if (this.disposed) return false;
		const result = this.descriptors.getViewDescriptorById('rocketbrain.results');
		const target = this.descriptors.getViewContainerById(location === 'services' ? dbServicesContainer : resultsContainer);
		if (!result || !target) return false;
		if (this.descriptors.getViewContainerByViewId(result.id)?.id !== target.id) {
			this.descriptors.moveViewsToContainer([result], target, undefined, 'rocketbrain-results-location');
		}
		return this.descriptors.getViewContainerByViewId(result.id)?.id === target.id;
	}

	private scheduleLayout(): void {
		this.pending = this.pending.then(async () => {
			await this.extensions.whenInstalledExtensionsRegistered();
			this.placeQueryResults(this.configuredQueryResultsLocation());
			const mode = this.currentMode();
			if (this.disposed || this.appliedMode === mode) {
				return;
			}
			this.closeMainGearMenu?.();
			await this.exitFocusViewMode();
			if (mode === 'database') {
				this.projectSpacePreview?.close(true);
				this.javaUsagesPopup?.close(true);
			}
			this.restoreToolWindows(false);
			if (mode === 'database' && this.projectDetachedHost) await this.disposeProjectDetachedHost(true, false);
			if (mode === 'database' && this.runDetachedHost) await this.disposeRunDetachedHost(true, false);
			if (mode === 'java' && this.databaseDetachedHost) await this.disposeDatabaseDetachedHost(true, false);
			await this.arrange(mode);
			if (mode === 'database' && this.views.isViewContainerVisible(filesContainer)) {
				await openDatabaseFiles(this.views);
			}
			this.appliedMode = mode;
			await this.ensureJavaProjectVisible();
			if (mode === 'java' && this.isProjectDetachedMode() && this.projectDetachedOpen) {
				await this.openProjectDetachedHost();
			}
			if (mode === 'java' && this.isRunDetachedMode() && this.runDetachedOpen) {
				try { await this.openRunDetachedHost(); }
				catch (error) {
					this.runToolWindowViewMode = 'dock-pinned';
					this.runDetachedOpen = false;
					this.persistRunDetachedState();
					await this.views.openViewContainer(javaRunContainer, true);
					this.notifications.error(error);
				}
			}
			if (mode === 'database' && this.isDatabaseDetachedMode() && this.databaseDetachedOpen) {
				await this.openDatabaseDetachedHost();
			}
			this.scheduleProjectUnpinnedVisibility();
			this.scheduleAdditionalUnpinnedVisibility();
			this.updateToolWindowMenu(mode);
		}).catch(error => this.notifications.error(error));
	}

	private clearToolWindowMenu(): void {
		for (const item of this.toolWindowMenuItems.splice(0)) item.dispose();
	}

	private updateToolWindowMenu(mode: WorkspaceMode): void {
		this.clearToolWindowMenu();
		const actions = mode === 'database'
			? [...this.databaseToolActions, this.javaSupplementaryActions[0], ...this.databaseSupplementaryActions]
			: [...this.javaToolActions, ...this.javaSupplementaryActions];
		for (const [order, action] of actions.entries()) {
			const index = this.toolActions.indexOf(action);
			this.toolWindowMenuItems.push(MenuRegistry.appendMenuItem(toolWindowsMenu, {
				group: 'navigation', order,
				command: { id: `rocketbrain.desktop.toolWindow.${index}`, title: action.label },
			}));
		}
	}

	private updateModeMenus(mode: WorkspaceMode): void {
		this.updateJetBrainsMenus(mode);
		this.findUsagesMenuItem?.dispose();
		this.findUsagesMenuItem = mode === 'java' ? MenuRegistry.appendMenuItem(findMenu, {
			group: 'usages', order: 0,
			command: { id: 'rocketbrain.java.findUsages', title: 'Find Usages…' },
		}) : undefined;
		this.projectOpenMenuItem?.dispose();
		this.projectOpenMenuItem = MenuRegistry.appendMenuItem(MenuId.MenubarFileMenu, {
			group: '2_open', order: 0,
			command: { id: mode === 'database' ? 'rocketbrain.db.project.open' : 'rocketbrain.java.openProject', title: 'Open…' },
		});
		this.projectImportMenuItem?.dispose();
		this.projectImportMenuItem = mode === 'java' ? MenuRegistry.appendMenuItem(MenuId.MenubarFileMenu, {
			group: '2_open', order: 2,
			command: { id: 'rocketbrain.java.importProject', title: 'Import Project…' },
		}) : undefined;
		this.projectFromExistingSourcesMenuItem?.dispose();
		this.projectFromExistingSourcesMenuItem = mode === 'java' ? MenuRegistry.appendMenuItem(fileNewMenu, {
			group: 'project', order: 2,
			command: { id: 'rocketbrain.java.projectFromExistingSources', title: 'Project from Existing Sources…' },
		}) : undefined;
		this.projectStructureMenuItem?.dispose();
		this.projectStructureMenuItem = mode === 'java' ? MenuRegistry.appendMenuItem(MenuId.MenubarFileMenu, {
			group: '5_project', order: 0,
			command: { id: 'rocketbrain.desktop.projectStructureDialog', title: 'Project Structure…' },
		}) : undefined;
		this.runConfigurationMenuItem?.dispose();
		this.runConfigurationMenuItem = mode === 'java' ? MenuRegistry.appendMenuItem(MenuId.MenubarDebugMenu, {
			group: '1_run', order: 3,
			command: { id: 'rocketbrain.desktop.runConfigurationsDialog', title: 'Edit Configurations…' },
		}) : undefined;
		this.databaseScriptMenuItem?.dispose();
		this.databaseScriptMenuItem = mode === 'database' ? MenuRegistry.appendMenuItem(MenuId.MenubarDebugMenu, {
			group: '1_run', order: 2,
			command: { id: 'rocketbrain.sql.runPickedFile', title: 'Run SQL Script…' },
		}) : undefined;
	}

	private clearJetBrainsMenus(): void {
		for (const item of this.jetBrainsMenuItems.splice(0)) item.dispose();
	}

	private updateJetBrainsMenus(mode: WorkspaceMode): void {
		this.clearJetBrainsMenus();
		const root = (menu: MenuId, title: string, order: number): void => {
			this.jetBrainsMenuItems.push(MenuRegistry.appendMenuItem(MenuId.MenubarMainMenu, {
				order, submenu: menu, title: { value: title, original: title, mnemonicTitle: `&&${title}` },
			}));
		};
		const action = (menu: MenuId, group: string, order: number, id: string, title: string): void => {
			this.jetBrainsMenuItems.push(MenuRegistry.appendMenuItem(menu, {
				group, order, command: { id, title },
			}));
		};
		root(codeMenu, 'Code', 5.1);
		root(refactorMenu, 'Refactor', 5.2);
		if (mode === 'java') root(buildMenu, 'Build', 5.3);
		root(toolsMenu, 'Tools', 6.5);
		if (mode === 'java') {
			action(codeMenu, '1_format', 0, 'editor.action.formatDocument', 'Reformat Code');
			action(codeMenu, '1_format', 1, 'editor.action.organizeImports', 'Optimize Imports');
			action(codeMenu, '2_generate', 0, 'rocketbrain.java.generateMembers', 'Generate…');
			action(codeMenu, '2_generate', 1, 'rocketbrain.java.implementMethods', 'Implement Methods…');
			action(codeMenu, '2_generate', 2, 'rocketbrain.java.overrideMethods', 'Override Methods…');
			action(codeMenu, '2_generate', 3, 'rocketbrain.java.previewFormatting', 'Preview Formatting…');
			action(refactorMenu, '1_refactor', 0, 'rocketbrain.java.refactor', 'Refactor This…');
			action(refactorMenu, '1_refactor', 1, 'editor.action.rename', 'Rename…');
			action(refactorMenu, '1_refactor', 2, 'rocketbrain.java.changeSignature', 'Change Signature…');
			action(refactorMenu, '1_refactor', 3, 'rocketbrain.java.encapsulateFields', 'Encapsulate Fields…');
			action(refactorMenu, '2_move', 0, 'rocketbrain.java.move', 'Move Class File…');
			action(refactorMenu, '2_move', 1, 'rocketbrain.java.safeDelete', 'Safe Delete…');
			this.jetBrainsMenuItems.push(MenuRegistry.appendMenuItem(refactorMenu, {
				group: '3_extract', order: 0, submenu: refactorExtractMenu, title: 'Extract',
			}));
			for (const [order, id, title] of [
				[0, 'rocketbrain.java.extractMethod', 'Method…'],
				[1, 'rocketbrain.java.extractVariable', 'Variable…'],
				[2, 'rocketbrain.java.extractField', 'Field…'],
				[3, 'rocketbrain.java.extractConstant', 'Constant…'],
				[4, 'rocketbrain.java.extractInterface', 'Interface…'],
			] as const) action(refactorExtractMenu, 'extract', order, id, title);
			action(refactorMenu, '3_extract', 1, 'rocketbrain.java.inlineMethod', 'Inline Method…');
			action(buildMenu, '1_build', 0, 'rocketbrain.java.workbench.build', 'Build Project');
			action(buildMenu, '1_build', 1, 'rocketbrain.java.workbench.rebuildProject', 'Rebuild Project');
			action(buildMenu, '2_sync', 0, 'rocketbrain.java.workbench.resync', 'Synchronize Project');
			action(buildMenu, '2_sync', 1, 'rocketbrain.java.workbench.tasks', 'Build Tasks…');
			action(toolsMenu, '1_analysis', 0, 'rocketbrain.java.inspectProject', 'Inspect Code…');
		} else {
			action(codeMenu, '1_format', 0, 'rocketbrain.sql.format', 'Reformat Code');
			action(codeMenu, '2_generate', 0, 'rocketbrain.database.generateFromCodeMenu', 'Generate…');
			action(refactorMenu, '1_refactor', 0, 'rocketbrain.sql.refactorThis', 'Refactor This…');
			action(refactorMenu, '1_refactor', 1, 'rocketbrain.sql.changeRoutineSignature', 'Change Routine Signature…');
			action(toolsMenu, '1_database', 0, 'rocketbrain.desktop.dataSourcesDialog', 'Data Sources…');
			action(toolsMenu, '1_database', 1, 'rocketbrain.sql.analyze', 'Analyze Current SQL…');
		}
		action(toolsMenu, '3_terminal', 0, 'workbench.action.terminal.new', 'Terminal');
	}

	private updateVersionControlMenu(): void {
		const kind = Number(this.context.getContextKeyValue('gitOpenRepositoryCount')) > 0 ? 'git' : 'vcs';
		if (this.versionControlMenuKind === kind) return;
		this.versionControlMenuItem?.dispose();
		this.versionControlMenuItem = MenuRegistry.appendMenuItem(MenuId.MenubarMainMenu, {
			order: 7.25, submenu: kind === 'git' ? gitMenu : vcsMenu,
			title: kind === 'git'
				? { value: 'Git', original: 'Git', mnemonicTitle: '&&Git' }
				: { value: 'VCS', original: 'VCS', mnemonicTitle: '&&VCS' },
		});
		this.versionControlMenuKind = kind;
	}

	private clearNamedLayoutMenu(): void {
		for (const item of this.namedLayoutMenuItems.splice(0)) item.dispose();
	}

	private clearViewingModeMenu(): void {
		for (const item of this.viewingModeMenuItems.splice(0)) item.dispose();
	}

	private viewingModeLabel(mode: ViewingMode): string {
		const name = {
			fullscreen: 'Full Screen', distraction: 'Distraction Free Mode',
			presentation: 'Presentation Mode', zen: 'Zen Mode', compact: 'Compact Mode'
		}[mode];
		const active = mode === 'fullscreen' ? this.root.classList.contains('fullscreen')
			: mode === 'zen' ? this.zenModeActive
				: mode === 'compact' ? this.compactMode : this.activeViewMode === mode;
		return `${active ? 'Exit' : 'Enter'} ${name}`;
	}

	private updateViewingModeMenu(): void {
		this.clearViewingModeMenu();
		const actions: { mode: ViewingMode; command: string }[] = [
			{ mode: 'fullscreen', command: 'rocketbrain.desktop.toggleFullScreen' },
			{ mode: 'distraction', command: 'rocketbrain.desktop.toggleDistractionFreeMode' },
			{ mode: 'presentation', command: 'rocketbrain.desktop.togglePresentationMode' },
			{ mode: 'zen', command: 'rocketbrain.desktop.toggleZenMode' },
			{ mode: 'compact', command: 'rocketbrain.desktop.toggleCompactMode' }
		];
		for (const [order, action] of actions.entries()) {
			this.viewingModeMenuItems.push(MenuRegistry.appendMenuItem(MenuId.MenubarAppearanceMenu, {
				group: '2_view_mode', order,
				command: { id: action.command, title: this.viewingModeLabel(action.mode) }
			}));
		}
	}

	private updateNamedLayoutMenu(mode: WorkspaceMode): void {
		this.clearNamedLayoutMenu();
		const selected = this.activeNamedLayouts.get(mode);
		this.namedLayoutMenuItems.push(MenuRegistry.appendMenuItem(layoutsMenu, {
			group: 'navigation', order: 0,
			command: { id: 'rocketbrain.desktop.resetToolWindowLayout', title: 'Default',
				...(!selected ? { icon: { id: 'check' } } : {}) },
		}));
		if (selected) {
			this.namedLayoutMenuItems.push(MenuRegistry.appendMenuItem(layoutsMenu, {
				group: 'save', order: 1,
				command: { id: 'rocketbrain.desktop.saveCurrentLayout', title: 'Save Changes in Current Layout' },
			}));
		}
		for (const [index, layout] of this.namedLayouts.filter(entry => entry.mode === mode).entries()) {
			const submenu = MenuId.for(`RocketbrainNamedLayout.${mode}.${layout.id}`);
			const prefix = `rocketbrain.desktop.namedLayout.${mode}.${layout.id}`;
			this.namedLayoutMenuItems.push(MenuRegistry.appendMenuItem(layoutsMenu, {
				group: 'navigation', order: index + 1, submenu,
				title: layout.name,
				...(selected === layout.id ? { icon: { id: 'check' } } : {}),
			}));
			for (const [action, order] of [['Apply', 0], ['Rename', 1], ['Delete', 2]] as const) {
				if (action === 'Delete' && selected === layout.id) continue;
				const id = `${prefix}.${action.toLowerCase()}`;
				this.namedLayoutMenuItems.push(CommandsRegistry.registerCommand(id, () =>
					action === 'Apply' ? this.applyNamedLayout(layout.id) :
						action === 'Rename' ? this.renameNamedLayout(layout.id) : this.deleteNamedLayout(layout.id)));
				this.namedLayoutMenuItems.push(MenuRegistry.appendMenuItem(submenu, {
					group: 'navigation', order, command: { id, title: action },
				}));
			}
		}
	}

	private persistNamedLayouts(): void {
		try { this.layoutStorage?.setItem('rocketbrain.workbench.namedLayouts.v1', JSON.stringify(this.namedLayouts)); }
		catch { this.notifications.error('Unable to save layouts in this profile.'); }
	}

	private setActiveNamedLayout(mode: WorkspaceMode, id: string | undefined): void {
		if (id) this.activeNamedLayouts.set(mode, id);
		else this.activeNamedLayouts.delete(mode);
		try { this.layoutStorage?.setItem(`rocketbrain.workbench.activeNamedLayout.${mode}`, id ?? ''); }
		catch { this.notifications.error('Unable to save the selected layout in this profile.'); }
		if (this.currentMode() === mode) this.updateNamedLayoutMenu(mode);
	}

	private async promptLayoutName(title: string, existing?: NamedLayout): Promise<string | undefined> {
		const result = await this.promptForm({
			title,
			fields: [{ name: 'name', label: 'Name', type: 'text', value: existing?.name,
				required: true, maxLength: 80 }],
			actions: [{ id: 'cancel', label: 'Cancel' },
				{ id: 'save', label: existing ? 'Rename' : 'Save', primary: true }],
		});
		if (result?.action !== 'save') return undefined;
		const name = String(result.values.name ?? '').normalize('NFC').trim();
		if (!name || name.length > 80 || /[\x00-\x1f\x7f]/.test(name) || name.toLocaleLowerCase() === 'default') {
			this.notifications.error('Enter a layout name of 1–80 characters other than Default.');
			return undefined;
		}
		if (this.namedLayouts.some(layout => layout.mode === this.currentMode() && layout.id !== existing?.id &&
			layout.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
			this.notifications.error('A layout with this name already exists.');
			return undefined;
		}
		return name;
	}

	private async saveNewLayout(): Promise<void> {
		await this.pending;
		const mode = this.currentMode();
		if (this.namedLayouts.filter(layout => layout.mode === mode).length >= 30) {
			this.notifications.error('This mode already has 30 saved layouts.');
			return;
		}
		const name = await this.promptLayoutName('Save Current Layout as New');
		if (!name || this.currentMode() !== mode) return;
		if (this.hiddenToolWindows) this.restoreToolWindows(false);
		let serial = 1;
		while (this.namedLayouts.some(layout => layout.mode === mode && layout.id === `layout-${serial}`)) serial++;
		const layout: NamedLayout = { id: `layout-${serial}`, name, mode,
			snapshot: this.captureModeLayout(mode) };
		this.namedLayouts.push(layout);
		this.persistNamedLayouts();
		this.rememberLayout('custom', mode);
		this.setActiveNamedLayout(mode, layout.id);
	}

	private async saveCurrentLayout(): Promise<void> {
		await this.pending;
		const mode = this.currentMode();
		const layout = this.namedLayouts.find(entry => entry.mode === mode && entry.id === this.activeNamedLayouts.get(mode));
		if (!layout) return;
		if (this.hiddenToolWindows) this.restoreToolWindows(false);
		layout.snapshot = this.captureModeLayout(mode);
		this.persistNamedLayouts();
	}

	private async applyNamedLayout(id: string): Promise<void> {
		await this.pending;
		const mode = this.currentMode();
		const layout = this.namedLayouts.find(entry => entry.mode === mode && entry.id === id);
		if (!layout) return;
		if (this.hiddenToolWindows) this.restoreToolWindows(false);
		const position = layout.snapshot.sideBarPosition;
		if ((position === Position.LEFT || position === Position.RIGHT) && this.layout.getSideBarPosition() !== position) {
			await this.commands.executeCommand(position === Position.LEFT ?
				'workbench.action.moveSideBarLeft' : 'workbench.action.moveSideBarRight');
		}
		this.rememberLayout('custom', mode);
		this.modeLayouts.set(mode, layout.snapshot);
		try { this.layoutStorage?.setItem(`rocketbrain.workbench.layoutState.${mode}`, JSON.stringify(layout.snapshot)); }
		catch { this.notifications.error('Unable to save the selected layout in this profile.'); }
		await this.restoreModeLayout(mode);
		this.setActiveNamedLayout(mode, id);
	}

	private async renameNamedLayout(id: string): Promise<void> {
		const mode = this.currentMode();
		const layout = this.namedLayouts.find(entry => entry.mode === mode && entry.id === id);
		if (!layout) return;
		const name = await this.promptLayoutName('Rename Layout', layout);
		if (!name || this.currentMode() !== mode) return;
		layout.name = name;
		this.persistNamedLayouts();
		this.updateNamedLayoutMenu(mode);
	}

	private async deleteNamedLayout(id: string): Promise<void> {
		const mode = this.currentMode();
		const index = this.namedLayouts.findIndex(entry => entry.mode === mode && entry.id === id);
		if (index < 0 || this.activeNamedLayouts.get(mode) === id) return;
		const result = await this.promptForm({
			title: 'Delete Layout', description: `Delete ${this.namedLayouts[index].name}?`, fields: [],
			actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'delete', label: 'Delete', primary: true }],
		});
		if (result?.action !== 'delete' || this.currentMode() !== mode) return;
		this.namedLayouts.splice(index, 1);
		this.persistNamedLayouts();
		this.updateNamedLayoutMenu(mode);
	}

	private async quickSwitchScheme(): Promise<void> {
		await this.pending;
		if (this.disposed) return;
		const mode = this.currentMode();
		const chosen = await this.quickInput.pick([{ label: 'Layout', id: 'layout' },
			{ label: 'View Mode', id: 'viewMode' }],
			{ placeHolder: 'Quick Switch Scheme', ignoreFocusLost: true });
		if (chosen?.id === 'layout' && this.currentMode() === mode) await this.quickSwitchLayout();
		if (chosen?.id === 'viewMode' && this.currentMode() === mode) await this.quickSwitchViewMode();
	}

	private async quickSwitchLayout(): Promise<void> {
		await this.pending;
		if (this.disposed) return;
		const mode = this.currentMode();
		const choices = [{ label: 'Default', id: null as string | null },
			...this.namedLayouts.filter(layout => layout.mode === mode)
				.map(layout => ({ label: layout.name, id: layout.id }))];
		const selected = await this.quickInput.pick(choices, { placeHolder: 'Layout', ignoreFocusLost: true });
		if (!selected || this.currentMode() !== mode) return;
		if (selected.id === null) await this.resetToolWindowLayout();
		else await this.applyNamedLayout(selected.id);
	}

	private async quickSwitchViewMode(): Promise<void> {
		const selected = await this.quickInput.pick([
			{ label: this.viewingModeLabel('fullscreen'), id: 'fullscreen' },
			{ label: this.viewingModeLabel('distraction'), id: 'distraction' },
			{ label: this.viewingModeLabel('presentation'), id: 'presentation' },
			{ label: this.viewingModeLabel('zen'), id: 'zen' },
			{ label: this.viewingModeLabel('compact'), id: 'compact' },
		], { placeHolder: 'View Mode', ignoreFocusLost: true });
		if (!selected || this.disposed) return;
		if (selected.id === 'distraction' || selected.id === 'presentation') {
			await this.toggleFocusViewMode(selected.id);
		} else if (selected.id === 'compact') {
			this.toggleCompactMode();
		} else {
			await this.toggleBuiltInViewingMode(selected.id === 'zen' ? 'zen' : 'fullscreen');
		}
	}

	private async toggleBuiltInViewingMode(mode: 'fullscreen' | 'zen'): Promise<void> {
		await this.exitFocusViewMode();
		await this.commands.executeCommand(mode === 'zen'
			? 'workbench.action.toggleZenMode' : 'workbench.action.toggleFullScreen');
		this.updateViewingModeMenu();
	}

	private toggleCompactMode(): void {
		this.compactMode = !this.compactMode;
		this.root.classList.toggle('rb-compact-mode', this.compactMode);
		try { this.layoutStorage?.setItem('rocketbrain.workbench.compactMode', String(this.compactMode)); }
		catch { /* Keep the setting in this window. */ }
		this.updateViewingModeMenu();
	}

	private async toggleFocusViewMode(mode: 'distraction' | 'presentation'): Promise<void> {
		if (this.activeViewMode === mode) return this.exitFocusViewMode();
		await this.exitFocusViewMode();
		const visible = new Map<Parts, boolean>();
		for (const part of [Parts.SIDEBAR_PART, Parts.AUXILIARYBAR_PART, Parts.PANEL_PART,
			Parts.ACTIVITYBAR_PART, Parts.STATUSBAR_PART]) visible.set(part, this.layout.isVisible(part));
		const snapshot: FocusViewSnapshot = { visible,
			centered: this.layout.isMainEditorLayoutCentered(),
			fullscreen: this.root.classList.contains('fullscreen'), fontZoomSteps: 0 };
		this.focusViewSnapshot = snapshot;
		this.activeViewMode = mode;
		try {
			for (const [part, wasVisible] of visible) if (wasVisible) this.layout.setPartHidden(true, part);
			this.layout.centerMainEditorLayout(true);
			this.root.classList.add('rb-distraction-free');
			if (mode === 'presentation') {
				this.root.classList.add('rb-presentation-mode');
				if (!snapshot.fullscreen) await this.commands.executeCommand('workbench.action.toggleFullScreen');
				for (let index = 0; index < 3; index++) {
					await this.commands.executeCommand('editor.action.fontZoomIn');
					snapshot.fontZoomSteps++;
				}
			}
		} catch (error) {
			await this.exitFocusViewMode();
			throw error;
		}
		this.updateViewingModeMenu();
	}

	private async exitFocusViewMode(): Promise<void> {
		const snapshot = this.focusViewSnapshot;
		const mode = this.activeViewMode;
		if (!snapshot || !mode) return;
		this.focusViewSnapshot = undefined;
		this.activeViewMode = undefined;
		try {
			if (mode === 'presentation') {
				for (let index = 0; index < snapshot.fontZoomSteps; index++) {
					await this.commands.executeCommand('editor.action.fontZoomOut');
				}
				if (this.root.classList.contains('fullscreen') !== snapshot.fullscreen) {
					await this.commands.executeCommand('workbench.action.toggleFullScreen');
				}
			}
		} finally {
			for (const [part, wasVisible] of snapshot.visible) {
				if (this.layout.isVisible(part) !== wasVisible) this.layout.setPartHidden(!wasVisible, part);
			}
			this.layout.centerMainEditorLayout(snapshot.centered);
			this.root.classList.remove('rb-distraction-free');
			this.root.classList.remove('rb-presentation-mode');
			this.updateViewingModeMenu();
		}
	}

	private toggleToolbar(): void {
		this.toolbarHidden = !this.toolbarHidden;
		this.root.classList.toggle('rb-toolbar-hidden', this.toolbarHidden);
		try { this.layoutStorage?.setItem('rocketbrain.workbench.toolbarHidden', String(this.toolbarHidden)); }
		catch { /* Keep this window's toolbar setting. */ }
	}

	private toggleStatusBar(): void {
		const hidden = this.layout.isVisible(Parts.STATUSBAR_PART);
		this.layout.setPartHidden(hidden, Parts.STATUSBAR_PART);
		this.statusBarHidden = hidden;
		try { this.layoutStorage?.setItem('rocketbrain.workbench.statusBarHidden', String(hidden)); }
		catch { /* Keep this window's status bar setting. */ }
	}

	private statusBarWidgetMenuItems(): ReturnType<typeof nativeMenuItems> {
		// The pinned Code OSS status bar exposes visibility, but not an entry enumeration.
		// Read the same live model used by its native status bar context menu.
		const part = this.statusbar.getPart(this.root) as unknown as {
			viewModel?: { entries?: readonly { id: string; name: string }[] };
		};
		const entries = part.viewModel?.entries;
		if (!Array.isArray(entries)) return [];
		const handled = new Set<string>();
		const items: ReturnType<typeof nativeMenuItems> = [];
		for (const entry of entries) {
			if (typeof entry.id !== 'string' || !entry.id || typeof entry.name !== 'string' ||
				!entry.name.trim() || handled.has(entry.id)) continue;
			handled.add(entry.id);
			let widget = this.statusBarWidgetCommands.get(entry.id);
			if (!widget) {
				const sequence = ++this.statusBarWidgetCommandSequence;
				const id = `rocketbrain.desktop.statusBarWidget.${sequence}`;
				const contextKey = `rocketbrain.statusBarWidget.${sequence}`;
				const visible = this.context.createKey(contextKey, this.statusbar.isEntryVisible(entry.id));
				const registration = CommandsRegistry.registerCommand(id, () => {
					this.statusbar.updateEntryVisibility(entry.id, !this.statusbar.isEntryVisible(entry.id));
					visible.set(this.statusbar.isEntryVisible(entry.id));
				});
				widget = { id, contextKey, visible, registration };
				this.statusBarWidgetCommands.set(entry.id, widget);
			} else {
				widget.visible.set(this.statusbar.isEntryVisible(entry.id));
			}
			items.push({ group: 'widgets', order: items.length, command: {
				id: widget.id, title: entry.name,
				toggled: ContextKeyExpr.equals(widget.contextKey, true),
			} });
		}
		return items;
	}

	private toggleToolWindowBars(): void {
		this.toolWindowBarsHidden = this.layout.isVisible(Parts.ACTIVITYBAR_PART);
		this.sideToolWindowBarsHidden.set(this.currentMode(), this.toolWindowBarsHidden);
		this.sideToolWindowBarsExplicit.set(this.currentMode(), true);
		this.layout.setPartHidden(this.toolWindowBarsHidden, Parts.ACTIVITYBAR_PART);
		this.javaRightTools.hidden = this.toolWindowBarsHidden || this.currentMode() === 'database' ||
			!(Number(this.context.getContextKeyValue('workspaceFolderCount')) > 0);
		try {
			this.layoutStorage?.setItem(`rocketbrain.workbench.toolWindowBarsHidden.${this.currentMode()}`, String(this.toolWindowBarsHidden));
			this.layoutStorage?.setItem(`rocketbrain.workbench.toolWindowBarsExplicit.${this.currentMode()}`, 'true');
			this.layoutStorage?.setItem('rocketbrain.workbench.toolWindowBarsHidden', String(this.toolWindowBarsHidden));
		}
		catch { /* Keep the current window setting. */ }
	}

	private toggleSingleToolWindowBar(): void {
		this.singleToolWindowBar = !this.singleToolWindowBar;
		try { this.layoutStorage?.setItem('rocketbrain.workbench.singleToolWindowBar', String(this.singleToolWindowBar)); }
		catch { /* Keep the current window setting. */ }
		this.applySideToolWindowBars(this.currentMode());
		this.updateActions();
	}

	private effectiveSideToolWindowBarsHidden(mode: WorkspaceMode): boolean {
		const preferred = this.sideToolWindowBarsHidden.get(mode) ?? (mode === 'database');
		return mode === 'database' && !this.singleToolWindowBar && !this.sideToolWindowBarsExplicit.get(mode)
			? false : preferred;
	}

	private applySideToolWindowBars(mode: WorkspaceMode): void {
		this.toolWindowBarsHidden = this.effectiveSideToolWindowBarsHidden(mode);
		if (this.layout.isVisible(Parts.ACTIVITYBAR_PART) === this.toolWindowBarsHidden) {
			this.layout.setPartHidden(this.toolWindowBarsHidden, Parts.ACTIVITYBAR_PART);
		}
		this.javaRightTools.hidden = this.toolWindowBarsHidden || mode === 'database' ||
			!(Number(this.context.getContextKeyValue('workspaceFolderCount')) > 0);
	}

	private hideActiveToolWindow(): void {
		if (this.runDetachedHost?.root.contains(this.runDetachedHost.root.ownerDocument.activeElement)) {
			void this.hideRunDetachedHost().catch(error => this.notifications.error(error));
			return;
		}
		const part = this.focusedToolPart();
		if (!part) return;
		const target = this.activeToolWindowAt(part);
		if (target?.kind === 'container') this.views.closeViewContainer(target.id);
		else if (target?.kind === 'view') this.views.closeView(target.id);
		else this.layout.setPartHidden(true, part);
		this.rememberLayout('custom');
		this.captureModeLayout(this.currentMode());
		this.updateToolButtons();
	}

	private async resetToolWindowLayout(): Promise<void> {
		this.restoreStructure = false;
		const mode = this.currentMode();
		if (mode === 'java') {
			await this.disposeProjectDetachedHost(true, false);
			this.setProjectRemovedFromSidebar(false);
			await this.disposeRunDetachedHost(true, false);
			this.projectToolWindowViewMode = 'dock-pinned';
			this.projectDetachedOpen = false;
			this.runToolWindowViewMode = 'dock-pinned';
			this.runDetachedOpen = false;
			try { this.layoutStorage?.setItem(projectToolWindowViewModeStorageKey, 'dock-pinned'); }
			catch { /* Keep the default for this window. */ }
			try { this.layoutStorage?.setItem(projectDetachedOpenStorageKey, 'false'); }
			catch { /* Keep the default for this window. */ }
			try { this.layoutStorage?.setItem(runToolWindowViewModeStorageKey, 'dock-pinned'); }
			catch { /* Keep the default for this window. */ }
			try { this.layoutStorage?.setItem(runDetachedOpenStorageKey, 'false'); }
			catch { /* Keep the default for this window. */ }
		} else {
			await this.disposeDatabaseDetachedHost(true, false);
			this.databaseToolWindowViewMode = 'dock-pinned';
			this.databaseDetachedOpen = false;
			this.persistDatabaseDetachedState();
		}
		this.toolWindowBarsHidden = mode === 'database';
		this.sideToolWindowBarsHidden.set(mode, this.toolWindowBarsHidden);
		this.sideToolWindowBarsExplicit.set(mode, false);
		try {
			this.layoutStorage?.setItem(`rocketbrain.workbench.toolWindowBarsHidden.${mode}`, String(this.toolWindowBarsHidden));
			this.layoutStorage?.setItem(`rocketbrain.workbench.toolWindowBarsExplicit.${mode}`, 'false');
			this.layoutStorage?.setItem('rocketbrain.workbench.toolWindowBarsHidden', String(this.toolWindowBarsHidden));
		}
		catch { /* Keep the current window setting. */ }
		if (this.layout.getSideBarPosition() !== Position.LEFT) {
			await this.commands.executeCommand('workbench.action.moveSideBarLeft');
		}
		await this.arrange(mode, true);
		this.appliedMode = mode;
		this.updateToolWindowMenu(mode);
		this.setActiveNamedLayout(mode, undefined);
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

	private onEditorTabDoubleClick(event: MouseEvent): void {
		if (!this.hideToolWindowsOnEditorTabDoubleClick || event.button !== 0 || this.closeDialog) return;
		const hasClass = (element: HTMLElement, name: string) =>
			typeof element.className === 'string' && element.className.split(/\s+/).includes(name);
		let tab: HTMLElement | undefined;
		for (let node = event.target as HTMLElement | null; node && node !== this.root; node = node.parentElement) {
			if (node.tagName === 'BUTTON' || hasClass(node, 'tab-actions') || hasClass(node, 'action-label')) return;
			if (hasClass(node, 'tab')) { tab = node; break; }
		}
		if (!tab) return;
		let tabs = false, editorGroup = false, editorPart = false;
		for (let node = tab.parentElement; node && node !== this.root; node = node.parentElement) {
			if (hasClass(node, 'tabs-container')) tabs = true;
			if (hasClass(node, 'editor-group-container')) editorGroup = true;
			if (hasClass(node, 'part') && hasClass(node, 'editor')) editorPart = true;
		}
		if (!tabs || !editorGroup || !editorPart) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		void this.toggleToolWindows();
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

	private rememberLayout(preference: LayoutPreference, mode = this.currentMode()): void {
		this.layoutPreferences.set(mode, preference);
		if (preference === 'default') this.modeLayouts.delete(mode);
		try {
			this.layoutStorage?.setItem(`rocketbrain.workbench.layout.${mode}`, preference);
			if (preference === 'default') this.layoutStorage?.setItem(`rocketbrain.workbench.layoutState.${mode}`, '');
		} catch { /* Use the current window. */ }
	}

	private captureModeLayout(mode: WorkspaceMode, persist = true): ModeLayoutSnapshot {
		const locations: ModeLayoutSnapshot['locations'] = {};
		const viewLocations: ModeLayoutSnapshot['viewLocations'] = {};
		for (const id of layoutContainerIds) {
			const descriptor = this.descriptors.getViewContainerById(id);
			const location = descriptor && this.descriptors.getViewContainerLocation(descriptor);
			if (location !== null && location !== undefined) locations[id] = location;
		}
		for (const id of layoutViewIds) {
			const location = this.descriptors.getViewLocationById(id);
			if (location !== null && location !== undefined) viewLocations[id] = location;
		}
		const slots = [
			['sidebar', Parts.SIDEBAR_PART, ViewContainerLocation.Sidebar],
			['auxiliary', Parts.AUXILIARYBAR_PART, ViewContainerLocation.AuxiliaryBar],
			['panel', Parts.PANEL_PART, ViewContainerLocation.Panel],
		] as const;
		const visible: ModeLayoutSnapshot['visible'] = {};
		const parts = {} as ModeLayoutSnapshot['parts'];
		const sizes: NonNullable<ModeLayoutSnapshot['sizes']> = {};
		for (const [slot, part, location] of slots) {
			parts[slot] = this.layout.isVisible(part);
			if (parts[slot]) visible[slot] = this.visibleCompositeId(part) ?? this.views.getVisibleViewContainer(location)?.id;
			if (mode === 'java' && slot === 'sidebar' && visible[slot] === nativeFilesContainer &&
				locations[projectContainer] === ViewContainerLocation.Sidebar) {
				visible[slot] = projectContainer;
			}
			const size = this.layout.getSize(part);
			if (Number.isFinite(size.width) && Number.isFinite(size.height)) {
				sizes[slot] = { width: size.width, height: size.height };
			}
		}
		const snapshot: ModeLayoutSnapshot = {
			locations, viewLocations, visible, parts,
			outlineContainer: this.descriptors.getViewContainerByViewId('outline')?.id,
			structureVisible: this.views.isViewVisible('outline') && parts.auxiliary,
			...(mode === 'java' ? { projectViewMode: this.projectToolWindowViewMode } : {}),
			...(mode === 'java' ? { projectDetachedOpen: this.projectDetachedOpen } : {}),
			panelPosition: this.layout.getPanelPosition(),
			sideBarPosition: this.layout.getSideBarPosition(), sizes,
		};
		if (persist) {
			this.modeLayouts.set(mode, snapshot);
			try { this.layoutStorage?.setItem(`rocketbrain.workbench.layoutState.${mode}`, JSON.stringify(snapshot)); }
			catch { /* Keep the placement for this window. */ }
		}
		return snapshot;
	}

	private visibleCompositeId(part: ToolWindowPart): string | undefined {
		const window = this.root.ownerDocument.defaultView!;
		const host = this.layout.getContainer(window, part);
		if (!host) return undefined;
		for (const composite of host.querySelectorAll<HTMLElement>('.composite[id]')) {
			if (composite.getClientRects().length && composite.getAttribute('aria-hidden') !== 'true' &&
				window.getComputedStyle(composite).visibility !== 'hidden') {
				return composite.id;
			}
		}
		return undefined;
	}

	private async restoreModeLayout(mode: WorkspaceMode): Promise<void> {
		const snapshot = this.modeLayouts.get(mode);
		if (!snapshot) {
			await this.preserveCustomLayout(mode);
			return;
		}
		if (mode === 'java' && (snapshot.projectViewMode === 'dock-pinned' ||
			snapshot.projectViewMode === 'dock-unpinned' || snapshot.projectViewMode === 'undock' ||
			snapshot.projectViewMode === 'float' || snapshot.projectViewMode === 'window')) {
			this.projectToolWindowViewMode = snapshot.projectViewMode;
			if (typeof snapshot.projectDetachedOpen === 'boolean') this.projectDetachedOpen = snapshot.projectDetachedOpen;
			try { this.layoutStorage?.setItem(projectToolWindowViewModeStorageKey, snapshot.projectViewMode); }
			catch { /* Keep the restored mode for this window. */ }
			try { this.layoutStorage?.setItem(projectDetachedOpenStorageKey, String(this.projectDetachedOpen)); }
			catch { /* Keep the restored state for this window. */ }
		}
		const validLocation = (value: unknown): value is ViewContainerLocation =>
			value === ViewContainerLocation.Sidebar || value === ViewContainerLocation.AuxiliaryBar || value === ViewContainerLocation.Panel;
		const validPosition = (value: unknown): value is Position =>
			value === Position.LEFT || value === Position.RIGHT || value === Position.TOP || value === Position.BOTTOM;
		if ((snapshot.sideBarPosition === Position.LEFT || snapshot.sideBarPosition === Position.RIGHT) &&
			this.layout.getSideBarPosition() !== snapshot.sideBarPosition) {
			await this.commands.executeCommand(snapshot.sideBarPosition === Position.LEFT ?
				'workbench.action.moveSideBarLeft' : 'workbench.action.moveSideBarRight');
		}
		if (validPosition(snapshot.panelPosition) && this.layout.getPanelPosition() !== snapshot.panelPosition) {
			this.layout.setPanelPosition(snapshot.panelPosition);
		}
		for (const id of layoutContainerIds) {
			const location = snapshot.locations[id];
			if (validLocation(location)) this.moveContainer(id, location);
		}
		for (const id of layoutViewIds) {
			const location = snapshot.viewLocations[id];
			const descriptor = this.descriptors.getViewDescriptorById(id);
			if (!descriptor || !validLocation(location)) continue;
			const exactContainer = id === 'outline' && snapshot.outlineContainer
				? this.descriptors.getViewContainerById(snapshot.outlineContainer) : undefined;
			if (exactContainer && this.descriptors.getViewContainerLocation(exactContainer) === location) {
				if (this.descriptors.getViewContainerByViewId(id)?.id !== exactContainer.id) {
					this.descriptors.moveViewsToContainer([descriptor], exactContainer, undefined, 'rocketbrain-workbench-user');
				}
			} else if (this.descriptors.getViewLocationById(id) !== location) {
				this.descriptors.moveViewToLocation(descriptor, location, 'rocketbrain-workbench-user');
			}
		}
		for (const slot of ['sidebar', 'auxiliary', 'panel'] as const) {
			const id = mode === 'java' && slot === 'sidebar' && snapshot.visible[slot] === nativeFilesContainer &&
				snapshot.locations[projectContainer] === ViewContainerLocation.Sidebar
				? projectContainer : snapshot.visible[slot];
			if (snapshot.parts[slot] === true && id) {
				if (layoutViewIds.includes(id) && this.descriptors.getViewDescriptorById(id)) {
					await this.views.openView(id);
				} else if (this.descriptors.getViewContainerById(id)) {
					await this.views.openViewContainer(id);
				} else if (this.descriptors.getViewDescriptorById(id)) {
					await this.views.openView(id);
				}
			}
		}
		if (mode === 'java' && snapshot.structureVisible) await this.views.openView('outline');
		for (const [slot, part] of [
			['sidebar', Parts.SIDEBAR_PART], ['auxiliary', Parts.AUXILIARYBAR_PART], ['panel', Parts.PANEL_PART]
		] as const) {
			if (snapshot.parts[slot] === false && this.layout.isVisible(part)) this.layout.setPartHidden(true, part);
			const size = snapshot.sizes?.[slot];
			if (this.layout.isVisible(part) && size && Number.isFinite(size.width) && Number.isFinite(size.height) &&
				size.width >= 100 && size.height >= 100 && size.width <= 10000 && size.height <= 10000) {
				this.layout.setSize(part, size);
			}
		}
		if (mode === 'java') this.scheduleProjectUnpinnedVisibility();
	}

	private async ensureJavaProjectVisible(): Promise<void> {
		if (this.isProjectDetachedMode() || this.currentMode() !== 'java' || this.appliedMode !== 'java' ||
			!this.layout.isVisible(Parts.SIDEBAR_PART) ||
			!this.views.isViewContainerVisible(nativeFilesContainer)) return;
		const project = this.descriptors.getViewContainerById(projectContainer);
		if (project && this.descriptors.getViewContainerLocation(project) === ViewContainerLocation.Sidebar) {
			await this.views.openViewContainer(projectContainer);
		}
	}

	private async captureCurrentLayout(): Promise<void> {
		await this.pending;
		if (this.disposed) return;
		this.captureVisibleLayoutIfChanged();
	}

	private captureVisibleLayoutIfChanged(): void {
		if (this.activeViewMode) return;
		if (this.hiddenToolWindows) this.restoreToolWindows(false);
		const mode = this.appliedMode ?? this.currentMode();
		if (this.layoutPreferences.get(mode) !== 'custom' && !this.matchesDefaultLayout(mode)) {
			this.rememberLayout('custom', mode);
		}
		if (this.layoutPreferences.get(mode) === 'custom') this.captureModeLayout(mode);
	}

	private defaultSideBarWidth(mode: WorkspaceMode): number {
		const stored = this.defaultSideBarWidths.get(mode);
		if (stored !== undefined) return stored;
		const width = mode === 'database'
			? Math.max(280, Math.min(900, Math.round(this.root.getBoundingClientRect().width / 3)))
			: this.homeSidebarRestoreWidth ?? (this.appliedMode ? 300 : Math.round(this.layout.getSize(Parts.SIDEBAR_PART).width));
		const result = Number.isFinite(width) && width >= 100 && width <= 10000 ? width : 300;
		this.defaultSideBarWidths.set(mode, result);
		try { this.layoutStorage?.setItem(`rocketbrain.workbench.defaultSideBarWidth.${mode}`, String(result)); }
		catch { /* Use this window's measured default. */ }
		return result;
	}

	private matchesDefaultLayout(mode: WorkspaceMode, legacyDatabaseFilesHidden = false): boolean {
		const database = mode === 'database';
		const location = (id: string) => {
			const descriptor = this.descriptors.getViewContainerById(id);
			return descriptor && this.descriptors.getViewContainerLocation(descriptor);
		};
		return this.layout.isVisible(Parts.SIDEBAR_PART)
			&& (mode !== 'java' || this.projectToolWindowViewMode === 'dock-pinned')
			&& this.layout.isVisible(Parts.ACTIVITYBAR_PART) !== this.toolWindowBarsHidden
			&& this.layout.getSideBarPosition() === Position.LEFT
			&& (this.defaultSideBarWidths.get(mode) === undefined ||
				Math.abs(this.layout.getSize(Parts.SIDEBAR_PART).width - this.defaultSideBarWidths.get(mode)!) <= 2)
			&& location(projectContainer) === ViewContainerLocation.Sidebar
			&& location(databaseContainer) === ViewContainerLocation.Sidebar
			&& location(filesContainer) === ViewContainerLocation.AuxiliaryBar
			&& location(debugContainer) === ViewContainerLocation.Panel
			&& location(resultsContainer) === ViewContainerLocation.Panel
			&& this.layout.getPanelPosition() === Position.BOTTOM
			&& (database && !legacyDatabaseFilesHidden
				? this.layout.isVisible(Parts.AUXILIARYBAR_PART) && this.views.isViewContainerVisible(filesContainer)
				: !this.layout.isVisible(Parts.AUXILIARYBAR_PART))
			&& !this.layout.isVisible(Parts.PANEL_PART);
	}

	private async preserveCustomLayout(mode: WorkspaceMode): Promise<void> {
		const target = mode === 'database' ? databaseContainer : projectContainer;
		const descriptor = this.descriptors.getViewContainerById(target);
		const location = descriptor && this.descriptors.getViewContainerLocation(descriptor);
		if (location === null || location === undefined) {
			return;
		}
		const part = location === ViewContainerLocation.Sidebar ? Parts.SIDEBAR_PART
			: location === ViewContainerLocation.AuxiliaryBar ? Parts.AUXILIARYBAR_PART
				: location === ViewContainerLocation.Panel ? Parts.PANEL_PART : undefined;
		if (part && this.layout.isVisible(part)) {
			await this.views.openViewContainer(target);
		}
	}

	private async arrange(mode: WorkspaceMode, forceDefault = false): Promise<void> {
		this.applySideToolWindowBars(mode);
		const firstJavaLayout = !forceDefault && !this.appliedMode && !this.layoutPreferences.has(mode) && mode === 'java';
		if (!forceDefault && !this.appliedMode && this.layoutPreferences.get(mode) !== 'custom' && !firstJavaLayout) {
			const sidebar = this.views.getVisibleViewContainer(ViewContainerLocation.Sidebar)?.id;
			const project = this.descriptors.getViewContainerById(projectContainer);
			const existingLayout = sidebar === projectContainer || sidebar === databaseContainer
				|| (!this.layout.isVisible(Parts.SIDEBAR_PART) && this.layout.isVisible(Parts.ACTIVITYBAR_PART))
				|| (project && this.descriptors.getViewContainerLocation(project) !== ViewContainerLocation.Sidebar);
			const legacyDatabaseLayout = mode === 'database' && sidebar === projectContainer
				&& this.layout.isVisible(Parts.PANEL_PART)
				&& this.views.getVisibleViewContainer(ViewContainerLocation.Panel)?.id === resultsContainer;
			const legacyHiddenFilesDefault = mode === 'database' && sidebar === databaseContainer
				&& this.matchesDefaultLayout(mode, true);
			if (existingLayout && !legacyDatabaseLayout && !legacyHiddenFilesDefault && !this.matchesDefaultLayout(mode)) {
				this.rememberLayout('custom');
			}
		}
		if (!forceDefault && this.layoutPreferences.get(mode) === 'custom') {
			await this.restoreModeLayout(mode);
			return;
		}
		if (this.layout.getSideBarPosition() !== Position.LEFT) {
			await this.commands.executeCommand('workbench.action.moveSideBarLeft');
		}
		const database = mode === 'database';
		if (forceDefault) {
			this.layout.setPartHidden(true, Parts.PANEL_PART);
			if (!database) this.layout.setPartHidden(true, Parts.AUXILIARYBAR_PART);
		}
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

		if (database || this.layout.isVisible(Parts.PANEL_PART)) {
			this.dockPanelAtBottom();
		}
		this.moveContainer(projectContainer, ViewContainerLocation.Sidebar);
		this.moveContainer(databaseContainer, ViewContainerLocation.Sidebar);
		this.moveContainer(filesContainer, ViewContainerLocation.AuxiliaryBar);
		this.moveContainer(mavenContainer, ViewContainerLocation.AuxiliaryBar);
		this.moveContainer(gradleContainer, ViewContainerLocation.AuxiliaryBar);
		this.moveContainer(gitCommitContainer, ViewContainerLocation.Sidebar);
		this.moveContainer(javaRunContainer, ViewContainerLocation.Panel);
		this.moveContainer(javaDebugContainer, ViewContainerLocation.Panel);
		this.moveContainer(gitLogContainer, ViewContainerLocation.Panel);
		this.moveContainer(debugContainer, ViewContainerLocation.Panel);
		this.moveContainer(resultsContainer, ViewContainerLocation.Panel);

		const currentOutline = this.descriptors.getViewDescriptorById('outline');
		if (currentOutline && database && outlineLocation === ViewContainerLocation.AuxiliaryBar) {
			const nativeExplorer = this.descriptors.getDefaultContainerById('outline');
			if (nativeExplorer && this.descriptors.getViewContainerByViewId('outline')?.id !== nativeExplorer.id) {
				this.descriptors.moveViewsToContainer([currentOutline], nativeExplorer, undefined, 'rocketbrain-workbench');
			}
		} else if (currentOutline && !database && outlineLocation !== ViewContainerLocation.AuxiliaryBar) {
			this.descriptors.moveViewToLocation(currentOutline, ViewContainerLocation.AuxiliaryBar, 'rocketbrain-workbench');
		}

		if (database) {
			this.layout.setPartHidden(true, Parts.PANEL_PART);
			await openDatabaseFiles(this.views);
			await this.views.openViewContainer(databaseContainer);
		} else {
			await this.views.openViewContainer(projectContainer);
			if (panelUnavailable || this.views.isViewContainerVisible(resultsContainer)) {
				this.layout.setPartHidden(true, Parts.PANEL_PART);
			}
			if (this.restoreStructure) {
				await this.views.openView('outline');
			} else if (firstJavaLayout || auxiliaryUnavailable || filesVisible || restoredEmptyStructure) {
				this.layout.setPartHidden(true, Parts.AUXILIARYBAR_PART);
			}
		}
		const targetWidth = mode === 'java' && this.homeSidebarAdjustedWidth !== undefined
			? this.homeSidebarAdjustedWidth : this.defaultSideBarWidth(mode);
		const currentSize = this.layout.getSize(Parts.SIDEBAR_PART);
		if (Math.abs(currentSize.width - targetWidth) > 2) {
			this.layout.setSize(Parts.SIDEBAR_PART, { width: targetWidth, height: currentSize.height });
		}
		this.updateHomeVisibility();
		this.rememberLayout('default');
	}

	private dockPanelAtBottom(): void {
		if (this.layout.getPanelPosition() !== Position.BOTTOM) {
			this.layout.setPanelPosition(Position.BOTTOM);
		}
	}

	private ensureInitialDatabasePanelHeight(): void {
		if (!this.initialDatabasePanelHeightPending || this.currentMode() !== 'database' ||
			!this.layout.isVisible(Parts.PANEL_PART) ||
			!this.views.isViewContainerVisible(resultsContainer) ||
			this.layout.getPanelPosition() !== Position.BOTTOM) return;
		const current = this.layout.getSize(Parts.PANEL_PART);
		const windowHeight = this.root.ownerDocument.defaultView?.innerHeight ?? this.root.getBoundingClientRect().height;
		const target = Math.max(320, Math.min(520, Math.round(windowHeight * 0.52)));
		if (Number.isFinite(current.width) && Number.isFinite(current.height) && current.height < target - 2) {
			this.layout.setSize(Parts.PANEL_PART, { width: current.width, height: target });
		}
		this.initialDatabasePanelHeightPending = false;
	}

	private async openMoreTools(): Promise<void> {
		const mode = this.currentMode();
		const actions = (mode === 'java'
			? [...this.javaToolActions, ...this.javaSupplementaryActions]
			: [...this.databaseToolActions, ...this.databaseSupplementaryActions])
			.filter(action => !this.projectRemovedFromSidebar || action !== this.javaToolActions[0]);
		const selected = await this.quickInput.pick(actions.map(action => ({ label: action.label, action })), {
			placeHolder: 'Select a tool window',
		});
		if (!this.disposed && mode === this.currentMode()) {
			await selected?.action.open?.();
		}
	}

	private updateDatabasePinnedTools(): void {
		for (const action of this.databaseTopActions) action.button?.remove();
		const ids = [databaseContainer, resultsContainer, filesContainer, 'rocketbrain.agentSessions.view'];
		for (const id of this.pinnedDatabaseTools) {
			const action = this.databaseTopActions[ids.indexOf(id)];
			if (action?.button) this.databasePinnedTools.append(action.button);
		}
	}

	private registerPinnedToolDrop(button: HTMLButtonElement, targetId: string): void {
		const canReorder = () => this.currentMode() === 'database' &&
			this.draggingToolWindow !== undefined && this.draggingToolWindow !== targetId &&
			this.pinnedDatabaseTools.has(this.draggingToolWindow) && this.pinnedDatabaseTools.has(targetId);
		const dragOver = (event: DragEvent) => {
			if (!canReorder()) return;
			event.preventDefault();
			event.stopPropagation();
			if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
		};
		const drop = (event: DragEvent) => {
			if (!canReorder()) return;
			event.preventDefault();
			event.stopPropagation();
			const source = this.draggingToolWindow!;
			this.closeToolWindowDrag?.();
			const ordered = [...this.pinnedDatabaseTools].filter(id => id !== source);
			ordered.splice(ordered.indexOf(targetId), 0, source);
			this.pinnedDatabaseTools.clear();
			for (const id of ordered) this.pinnedDatabaseTools.add(id);
			try { this.layoutStorage?.setItem('rocketbrain.workbench.databasePinnedTools', JSON.stringify(ordered)); }
			catch { /* Keep the current window's order. */ }
			this.updateDatabasePinnedTools();
		};
		button.addEventListener('dragover', dragOver);
		button.addEventListener('drop', drop);
		this.disposables.add({ dispose: () => {
			button.removeEventListener('dragover', dragOver);
			button.removeEventListener('drop', drop);
		} });
	}

	private setDatabaseToolPinned(id: string, pinned: boolean): void {
		if (![databaseContainer, resultsContainer, filesContainer, 'rocketbrain.agentSessions.view'].includes(id)) return;
		if (pinned) this.pinnedDatabaseTools.add(id);
		else this.pinnedDatabaseTools.delete(id);
		try { this.layoutStorage?.setItem('rocketbrain.workbench.databasePinnedTools', JSON.stringify([...this.pinnedDatabaseTools])); }
		catch { /* Keep the current window setting. */ }
		this.updateDatabasePinnedTools();
		this.updateToolButtons();
	}

	private finishCheckedMenuItem(item: HTMLButtonElement, checked: boolean, close: () => void,
		focusAfterClose?: HTMLElement): void {
		item.setAttribute('aria-checked', String(checked));
		if (this.keepPopupsOpenForToggleItems) item.focus();
		else { close(); focusAfterClose?.focus(); }
	}

	private showDatabaseToolWindowBarMenu(point: { x: number; y: number }): void {
		this.closeToolWindowMenu?.();
		const opener = this.databaseTopTools.lastElementChild as HTMLButtonElement | null;
		if (!opener) return;
		const document = this.databaseTopTools.ownerDocument;
		const viewport = document.defaultView!;
		const menu = this.element('div', 'rb-tool-window-context-menu rb-database-bar-context-menu');
		menu.setAttribute('role', 'menu');
		menu.setAttribute('aria-label', 'Tool window bar');
		menu.style.left = `${Math.max(8, Math.min(point.x, viewport.innerWidth - 234))}px`;
		menu.style.top = `${Math.max(8, Math.min(point.y, viewport.innerHeight - 36))}px`;
		const names = this.element('button', 'rb-tool-window-context-item');
		names.type = 'button'; names.textContent = 'Show Tool Window Names';
		names.setAttribute('role', 'menuitemcheckbox');
		names.setAttribute('aria-checked', String(this.showDatabaseToolWindowNames));
		const close = () => {
			menu.remove();
			document.removeEventListener('pointerdown', outside, true);
			document.removeEventListener('focusin', focusOutside, true);
			document.removeEventListener('keydown', keydown, true);
			if (this.closeToolWindowMenu === close) this.closeToolWindowMenu = undefined;
		};
		const outside = (event: PointerEvent) => {
			if (!menu.contains(event.target as Node)) close();
		};
		const focusOutside = (event: FocusEvent) => {
			if (!menu.contains(event.target as Node)) close();
		};
		const keydown = (event: KeyboardEvent) => {
			if (!menu.contains(document.activeElement)) return;
			if (event.key === 'Escape') {
				event.preventDefault(); event.stopPropagation(); close(); opener.focus();
			} else if (event.key === 'Tab') close();
		};
		names.addEventListener('click', () => {
			this.showDatabaseToolWindowNames = !this.showDatabaseToolWindowNames;
			this.databaseTopTools.classList.toggle('rb-show-tool-window-names', this.showDatabaseToolWindowNames);
			try { this.layoutStorage?.setItem('rocketbrain.workbench.databaseToolWindowNames',
				String(this.showDatabaseToolWindowNames)); }
			catch { /* Keep the current window choice. */ }
			this.finishCheckedMenuItem(names, this.showDatabaseToolWindowNames, close, opener);
		});
		menu.append(names); this.root.append(menu);
		document.addEventListener('pointerdown', outside, true);
		document.addEventListener('focusin', focusOutside, true);
		document.addEventListener('keydown', keydown, true);
		this.closeToolWindowMenu = close;
		names.focus();
	}

	private async openDatabaseTopMore(): Promise<void> {
		if (this.currentMode() !== 'database') return;
		const ids = [databaseContainer, resultsContainer, filesContainer, 'rocketbrain.agentSessions.view'];
		const items = this.databaseToolActions.map((action, index) => {
			const id = ids[index];
			const pinned = this.pinnedDatabaseTools.has(id);
			return { label: action.label, id, action,
				buttons: [{ iconClass: `codicon codicon-${pinned ? 'pinned' : 'pin'}`,
					tooltip: `${pinned ? 'Unpin' : 'Pin'} ${action.label}`, alwaysVisible: true }] };
		});
		const selected = await this.quickInput.pick(items, {
			placeHolder: 'More tool windows',
			onDidTriggerItemButton: ({ item }) => this.setDatabaseToolPinned(item.id, !this.pinnedDatabaseTools.has(item.id)),
		});
		if (selected && !this.disposed && this.currentMode() === 'database') await selected.action.open?.();
	}

	private async openMoreJavaActions(): Promise<void> {
		if (this.currentMode() !== 'java') return;
		const selected = await this.quickInput.pick(this.javaActions.filter(action =>
			!this.toolbarState.java.includes(action.label)).map(action => ({
			label: action.label, action,
		})), { placeHolder: 'Java actions' });
		if (!selected || this.disposed || this.currentMode() !== 'java' || selected.action.enabled?.() === false) return;
		if (selected.action.command) await this.commands.executeCommand(selected.action.command);
		else await selected.action.run?.();
	}

	private async openMoreDatabaseActions(): Promise<void> {
		if (this.currentMode() !== 'database') return;
		const selected = await this.quickInput.pick(this.databaseActions.filter(action =>
			!this.toolbarState.database.includes(action.label)).map(action => ({
			label: action.label, action,
		})), { placeHolder: 'Database actions' });
		if (!selected || this.disposed || this.currentMode() !== 'database' || selected.action.enabled?.() === false) return;
		if (selected.action.command) await this.commands.executeCommand(selected.action.command);
		else await selected.action.run?.();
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
		const tools = (mode === 'java'
			? [...this.javaToolActions, ...this.javaSupplementaryActions]
			: [...this.databaseToolActions, ...this.databaseSupplementaryActions])
			.filter(action => !this.projectRemovedFromSidebar || action !== this.javaToolActions[0]);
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

	private scheduleProjectUnpinnedVisibility(): void {
		if (this.projectToolWindowViewMode !== 'dock-unpinned' || this.currentMode() !== 'java') return;
		const window = this.root.ownerDocument.defaultView!;
		if (this.projectUnpinnedFocusCheck !== undefined) window.clearTimeout(this.projectUnpinnedFocusCheck);
		this.projectUnpinnedFocusCheck = window.setTimeout(() => {
			this.projectUnpinnedFocusCheck = undefined;
			if (this.disposed || this.currentMode() !== 'java' ||
				this.projectToolWindowViewMode !== 'dock-unpinned' || this.closeToolWindowMenu) return;
			const project = this.descriptors.getViewContainerById(projectContainer);
			const location = project && this.descriptors.getViewContainerLocation(project);
			const part = location === ViewContainerLocation.Sidebar ? Parts.SIDEBAR_PART
				: location === ViewContainerLocation.AuxiliaryBar ? Parts.AUXILIARYBAR_PART
					: location === ViewContainerLocation.Panel ? Parts.PANEL_PART : undefined;
			if (part && this.layout.isVisible(part) && this.views.isViewContainerVisible(projectContainer) &&
				!this.layout.hasFocus(part)) {
				this.layout.setPartHidden(true, part);
				this.updateToolButtons();
			}
		}, 0);
	}

	private toolPartForContainer(id: string): ToolWindowPart | undefined {
		const descriptor = this.descriptors.getViewContainerById(id);
		const location = descriptor && this.descriptors.getViewContainerLocation(descriptor);
		return location === ViewContainerLocation.Sidebar ? Parts.SIDEBAR_PART
			: location === ViewContainerLocation.AuxiliaryBar ? Parts.AUXILIARYBAR_PART
				: location === ViewContainerLocation.Panel ? Parts.PANEL_PART : undefined;
	}

	private hideUnpinnedToolWindow(id: string): void {
		const part = this.toolPartForContainer(id);
		if (part && this.layout.isVisible(part) && this.views.isViewContainerVisible(id) &&
			(this.visibleCompositeId(part) ?? this.views.getVisibleViewContainer(toolWindowLocations[part])?.id) === id) {
			this.layout.setPartHidden(true, part);
			this.updateToolButtons();
		}
	}

	private scheduleAdditionalUnpinnedVisibility(): void {
		const id = this.currentMode() === 'database' && this.databaseToolWindowViewMode === 'dock-unpinned'
			? databaseContainer : this.currentMode() === 'java' && this.runToolWindowViewMode === 'dock-unpinned'
				? javaRunContainer : undefined;
		if (!id) return;
		const window = this.root.ownerDocument.defaultView!;
		if (this.additionalUnpinnedFocusCheck !== undefined) window.clearTimeout(this.additionalUnpinnedFocusCheck);
		this.additionalUnpinnedFocusCheck = window.setTimeout(() => {
			this.additionalUnpinnedFocusCheck = undefined;
			if (this.disposed || this.closeToolWindowMenu ||
				(id === databaseContainer && (this.currentMode() !== 'database' || this.databaseToolWindowViewMode !== 'dock-unpinned')) ||
				(id === javaRunContainer && (this.currentMode() !== 'java' || this.runToolWindowViewMode !== 'dock-unpinned'))) return;
			const part = this.toolPartForContainer(id);
			if (part && !this.layout.hasFocus(part)) this.hideUnpinnedToolWindow(id);
		}, 0);
	}

	private setProjectToolWindowViewMode(mode: ProjectToolWindowViewMode): Promise<void> {
		const next = this.projectDetachedTransition.then(() => this.applyProjectToolWindowViewMode(mode));
		this.projectDetachedTransition = next.catch(() => undefined);
		return next;
	}

	private async applyProjectToolWindowViewMode(mode: ProjectToolWindowViewMode): Promise<void> {
		if (this.projectDetachedOpening) await this.projectDetachedOpening;
		const previousMode = this.projectToolWindowViewMode;
		const previousOpen = this.projectDetachedOpen;
		if (this.projectDetachedHost) await this.disposeProjectDetachedHost(true, false);
		this.projectToolWindowViewMode = mode;
		this.projectDetachedOpen = this.isProjectDetachedMode();
		try {
			if (this.projectDetachedOpen) await this.openProjectDetachedHost();
			else {
				await this.views.openViewContainer(projectContainer, true);
				this.projectTreeView()?.setVisibility(true);
			}
		} catch (error) {
			this.projectToolWindowViewMode = previousMode;
			this.projectDetachedOpen = previousOpen;
			try {
				if (previousOpen && this.isProjectDetachedMode()) await this.openProjectDetachedHost();
				else {
					await this.views.openViewContainer(projectContainer, true);
					this.projectTreeView()?.setVisibility(true);
				}
			} catch {
				// A failed window host must leave the single Project tree in its native container.
				this.projectToolWindowViewMode = 'dock-pinned';
				this.projectDetachedOpen = false;
				await this.views.openViewContainer(projectContainer, true);
				this.projectTreeView()?.setVisibility(true);
			}
			this.persistProjectDetachedState();
			this.captureModeLayout('java');
			throw error;
		}
		this.persistProjectDetachedState();
		this.rememberLayout('custom', 'java');
		this.captureModeLayout('java');
		this.updateToolButtons();
	}

	private isProjectDetachedMode(): boolean {
		return this.projectToolWindowViewMode === 'undock' ||
			this.projectToolWindowViewMode === 'float' || this.projectToolWindowViewMode === 'window';
	}

	private projectTreeView(): ITreeView | undefined {
		const views = Registry.as<IViewsRegistry>('workbench.registry.view');
		return (views.getView('rocketbrain.project') as ITreeViewDescriptor | null)?.treeView;
	}

	private showProjectSpacePreview(payload: { key: string; token: number; title: string; text: string }): boolean {
		if (this.currentMode() !== 'java' || typeof payload?.key !== 'string' || payload.key.length > 2048 ||
			!Number.isSafeInteger(payload.token) || payload.token < 1 ||
			typeof payload.title !== 'string' || payload.title.length > 200 ||
			typeof payload.text !== 'string' || payload.text.length > 262144 || payload.text.includes('\0')) return false;
		const lines = payload.text.replace(/\r\n/g, '\n').split('\n');
		if (lines.length > 5000) return false;
		if (this.projectSpacePreview?.key === payload.key && this.projectSpacePreview.text === payload.text) {
			this.projectSpacePreview.token = payload.token;
			this.projectSpacePreview.focus();
			return true;
		}
		this.projectSpacePreview?.close(false);
		const treeContainer = this.projectTreeView()?.container as HTMLElement | undefined;
		if (!treeContainer) return false;
		const document = treeContainer.ownerDocument;
		const viewport = document.defaultView;
		if (!viewport) return false;
		const host = this.projectDetachedHost?.auxiliary?.container &&
			this.projectDetachedHost.body.contains(treeContainer)
			? this.projectDetachedHost.auxiliary.container : this.root;
		const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => {
			const element = document.createElement(tag);
			element.className = className;
			return element;
		};
		const popup = make('section', 'rb-project-space-preview');
		popup.setAttribute('role', 'dialog');
		popup.setAttribute('aria-modal', 'false');
		popup.setAttribute('aria-label', `Preview: ${payload.title}`);
		const header = make('header', 'rb-project-space-header');
		const title = make('span', 'rb-project-space-title'); title.textContent = payload.title;
		const open = make('button', 'rb-project-space-open'); open.type = 'button'; open.textContent = 'Open in Editor';
		const dismiss = make('button', 'rb-project-space-close'); dismiss.type = 'button'; dismiss.textContent = 'Close';
		header.append(title, open, dismiss);
		const content = make('div', 'rb-project-space-content');
		content.setAttribute('role', 'region');
		content.setAttribute('aria-label', 'File preview');
		content.setAttribute('tabindex', '0');
		for (const [index, line] of lines.entries()) {
			const row = make('div', 'rb-project-space-line');
			const number = make('span', 'rb-project-space-number'); number.textContent = String(index + 1);
			const code = make('span', 'rb-project-space-code'); code.textContent = line;
			row.append(number, code); content.append(row);
		}
		popup.append(header, content);
		host.append(popup);
		const anchor = treeContainer.querySelector('.monaco-list-row.focused') ||
			treeContainer.querySelector('.monaco-list-row.selected') || treeContainer;
		const place = () => {
			const rect = anchor.getBoundingClientRect();
			const width = Math.min(680, Math.max(280, viewport.innerWidth - 24));
			const height = Math.min(480, Math.max(160, viewport.innerHeight - 56));
			const preferredLeft = rect.right + 12 + width <= viewport.innerWidth - 8
				? rect.right + 12 : rect.left - width - 12;
			popup.style.left = `${Math.max(8, Math.min(preferredLeft, viewport.innerWidth - width - 8))}px`;
			popup.style.top = `${Math.max(8, Math.min(rect.top - 16, viewport.innerHeight - height - 8))}px`;
			popup.style.width = `${width}px`;
			popup.style.height = `${height}px`;
		};
		const previousFocus = document.activeElement as HTMLElement | null;
		let closed = false;
		let state: ProjectSpacePreview;
		const close = (notifyExtension: boolean) => {
			if (closed) return;
			closed = true;
			document.removeEventListener('keydown', onKeyDown, true);
			document.removeEventListener('pointerdown', onPointerDown, true);
			viewport.removeEventListener('resize', place);
			popup.remove();
			if (this.projectSpacePreview?.root === popup) this.projectSpacePreview = undefined;
			previousFocus?.focus?.();
			if (notifyExtension) void this.commands.executeCommand('rocketbrain.project.previewDismissed',
				{ key: state.key, token: state.token })
				.catch(() => {});
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault(); event.stopPropagation(); close(true);
		};
		const onPointerDown = (event: PointerEvent) => {
			if (!popup.contains(event.target as Node)) close(true);
		};
		open.addEventListener('click', () => {
			close(false);
			void this.commands.executeCommand('rocketbrain.project.previewOpen').catch(error => this.notifications.error(error));
		});
		dismiss.addEventListener('click', () => close(true));
		place();
		document.addEventListener('keydown', onKeyDown, true);
		document.addEventListener('pointerdown', onPointerDown, true);
		viewport.addEventListener('resize', place);
		state = { key: payload.key, text: payload.text, token: payload.token, root: popup, close, focus: () => content.focus() };
		this.projectSpacePreview = state;
		content.focus();
		return true;
	}

	private showJavaUsagesPopup(payload: { id: number }): boolean {
		if (this.currentMode() !== 'java' || !Number.isSafeInteger(payload?.id) || payload.id < 1) return false;
		const document = this.root.ownerDocument;
		const viewport = document.defaultView;
		if (!viewport) return false;
		this.javaUsagesPopup?.close(true);
		this.projectSpacePreview?.close(true);
		const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => {
			const element = document.createElement(tag);
			element.className = className;
			return element;
		};
		const popup = make('section', 'rb-java-usages-popup');
		popup.setAttribute('role', 'dialog');
		popup.setAttribute('aria-modal', 'false');
		popup.setAttribute('aria-label', 'Show Usages');
		popup.setAttribute('tabindex', '0');
		const header = make('header', 'rb-java-usages-header');
		const title = make('span', 'rb-java-usages-title'); title.textContent = 'Show Usages';
		const dismiss = make('button', 'rb-java-usages-close'); dismiss.type = 'button'; dismiss.textContent = 'Close';
		const toolbar = make('div', 'rb-java-usages-toolbar');
		const list = make('div', 'rb-java-usages-list'); list.setAttribute('role', 'listbox');
		const note = make('div', 'rb-java-usages-note');
		header.append(title, dismiss);
		popup.append(header, toolbar, list, note);
		this.root.append(popup);
		const editor = this.root.querySelector('.monaco-editor.focused') ||
			this.root.querySelector('.monaco-editor') || this.root;
		const rect = editor.getBoundingClientRect();
		const width = Math.min(640, Math.max(340, viewport.innerWidth - 24));
		const height = Math.min(520, Math.max(220, viewport.innerHeight - 56));
		let left = Math.max(8, Math.min(rect.left + 80, viewport.innerWidth - width - 8));
		let top = Math.max(8, Math.min(rect.top + 48, viewport.innerHeight - height - 8));
		const place = () => {
			left = Math.max(8, Math.min(left, viewport.innerWidth - width - 8));
			top = Math.max(8, Math.min(top, viewport.innerHeight - height - 8));
			popup.style.left = `${left}px`; popup.style.top = `${top}px`;
			popup.style.width = `${width}px`; popup.style.height = `${height}px`;
		};
		place();
		let closed = false;
		let selected = -1;
		let rows: HTMLButtonElement[] = [];
		let drag: { pointerId?: number; x: number; y: number; left: number; top: number } | undefined;
		const previousFocus = document.activeElement as HTMLElement | null;
		let state: JavaUsagesPopup;
		const send = (action: 'hide' | 'button' | 'accept', extra: Record<string, unknown> = {}) =>
			void this.commands.executeCommand('rocketbrain.java.usagePopupInput',
				{ id: state.id, revision: state.revision, action, ...extra }).catch(() => {});
		const close = (notifyExtension: boolean) => {
			if (closed) return;
			closed = true;
			releaseDrag();
			document.removeEventListener('keydown', onKeyDown, true);
			document.removeEventListener('pointerdown', onPointerDown, true);
			document.removeEventListener('pointermove', onPointerMove, true);
			document.removeEventListener('pointerup', onPointerUp, true);
			document.removeEventListener('pointercancel', onPointerUp, true);
			header.removeEventListener('lostpointercapture', onLostPointerCapture);
			viewport.removeEventListener('resize', place);
			viewport.removeEventListener('blur', onBlur);
			popup.remove();
			if (this.javaUsagesPopup?.root === popup) this.javaUsagesPopup = undefined;
			previousFocus?.focus?.();
			if (notifyExtension) send('hide');
		};
		const select = (index: number, focus: boolean) => {
			if (index < 0 || index >= rows.length) return;
			selected = index;
			for (const [rowIndex, row] of rows.entries()) {
				row.setAttribute('aria-selected', String(rowIndex === index));
			}
			if (focus) rows[index].focus();
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault(); event.stopPropagation(); close(true);
				return;
			}
			const target = event.target as Node | null;
			if (target !== popup && target !== list && !rows.some(row => row.contains(target))) return;
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				if (!rows.length) return;
				event.preventDefault(); event.stopPropagation();
				select((selected + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length, true);
			} else if (event.key === 'Enter' && selected >= 0) {
				event.preventDefault(); event.stopPropagation();
				rows[selected].click();
			}
		};
		const onPointerDown = (event: PointerEvent) => {
			if (!popup.contains(event.target as Node)) close(true);
		};
		const onPointerMove = (event: PointerEvent) => {
			if (!drag || (typeof drag.pointerId === 'number' && event.pointerId !== drag.pointerId)) return;
			left = drag.left + event.clientX - drag.x;
			top = drag.top + event.clientY - drag.y;
			place();
		};
		const releaseDrag = () => {
			const pointerId = drag?.pointerId;
			drag = undefined;
			if (typeof pointerId === 'number' && header.hasPointerCapture?.(pointerId)) {
				try { header.releasePointerCapture(pointerId); } catch { /* The host may have ended capture. */ }
			}
		};
		const onPointerUp = (event?: PointerEvent) => {
			if (drag && typeof drag.pointerId === 'number' &&
				typeof event?.pointerId === 'number' && event.pointerId !== drag.pointerId) return;
			releaseDrag();
		};
		const onLostPointerCapture = () => { drag = undefined; };
		const onBlur = () => releaseDrag();
		header.addEventListener('pointerdown', (event: PointerEvent) => {
			if (event.button !== 0 || event.target === dismiss) return;
			const pointerId = Number.isSafeInteger(event.pointerId) ? event.pointerId : undefined;
			drag = { pointerId, x: event.clientX, y: event.clientY, left, top };
			if (typeof pointerId === 'number') {
				try { header.setPointerCapture?.(pointerId); } catch { /* Keep local drag cancellation. */ }
			}
			event.preventDefault();
		});
		dismiss.addEventListener('click', () => close(true));
		document.addEventListener('keydown', onKeyDown, true);
		document.addEventListener('pointerdown', onPointerDown, true);
		document.addEventListener('pointermove', onPointerMove, true);
		document.addEventListener('pointerup', onPointerUp, true);
		document.addEventListener('pointercancel', onPointerUp, true);
		header.addEventListener('lostpointercapture', onLostPointerCapture);
		viewport.addEventListener('resize', place);
		viewport.addEventListener('blur', onBlur);
		state = { id: payload.id, revision: 0, root: popup, close, update: updatePayload => {
			if (closed || updatePayload?.id !== state.id ||
				!Number.isSafeInteger(updatePayload.revision) || updatePayload.revision <= state.revision ||
				typeof updatePayload.title !== 'string' || updatePayload.title.length > 300 ||
				typeof updatePayload.placeholder !== 'string' || updatePayload.placeholder.length > 1000 ||
				typeof updatePayload.busy !== 'boolean' ||
				!Array.isArray(updatePayload.buttons) || updatePayload.buttons.length > 12 ||
				!Array.isArray(updatePayload.items) || updatePayload.items.length > 10000 ||
				!updatePayload.buttons.every(button => button && typeof button.id === 'string' &&
					button.id.length <= 80 && typeof button.label === 'string' &&
					button.label.length <= 200 && typeof button.hidden === 'boolean') ||
				!updatePayload.items.every(item => item && ['usage', 'more', 'empty'].includes(item.kind) &&
					typeof item.label === 'string' && item.label.length <= 300 &&
					typeof item.description === 'string' && item.description.length <= 500 &&
					typeof item.detail === 'string' && item.detail.length <= 500)) return false;
			state.revision = updatePayload.revision;
			const previousSelection = selected;
			const previousFocus = document.activeElement as HTMLElement | null;
			const focusWasOnRow = rows.includes(previousFocus as HTMLButtonElement);
			const focusWasInside = popup.contains(previousFocus as Node);
			title.textContent = updatePayload.title;
			note.textContent = updatePayload.placeholder;
			toolbar.replaceChildren();
			for (const button of updatePayload.buttons) {
				const action = make('button', 'rb-java-usages-filter');
				action.type = 'button';
				action.textContent = button.id === 'scope' ? 'Scope' : button.id === 'find' ? 'Find' :
					button.label.replace(/^(Show|Hide) /, '').replace(/ usages$/, '');
				action.setAttribute('aria-label', button.label);
				action.setAttribute('aria-pressed', String(!button.hidden));
				const revision = state.revision;
				action.addEventListener('click', () => send('button', { buttonId: button.id, revision }));
				toolbar.append(action);
			}
			list.replaceChildren();
			rows = [];
			for (const [index, item] of updatePayload.items.entries()) {
				if (item.kind === 'empty') {
					const empty = make('div', 'rb-java-usages-empty'); empty.textContent = item.label;
					list.append(empty); continue;
				}
				const row = make('button', 'rb-java-usages-row'); row.type = 'button';
				row.setAttribute('role', 'option');
				const main = make('span', 'rb-java-usages-row-main'); main.textContent = item.label;
				const description = make('span', 'rb-java-usages-row-description'); description.textContent = item.description;
				const detail = make('span', 'rb-java-usages-row-detail'); detail.textContent = item.detail;
				row.append(main, description, detail);
				const revision = state.revision;
				row.addEventListener('click', () => send('accept', { index, revision }));
				list.append(row); rows.push(row);
			}
			selected = -1;
			if (rows.length) select(Math.min(Math.max(previousSelection, 0), rows.length - 1), focusWasOnRow);
			else if (updatePayload.busy) {
				const waiting = make('div', 'rb-java-usages-empty'); waiting.textContent = 'Searching…';
				list.append(waiting);
			}
			if (focusWasInside && !focusWasOnRow) popup.focus();
			return true;
		} };
		this.javaUsagesPopup = state;
		popup.focus();
		return true;
	}

	private projectToolPart(): ToolWindowPart | undefined {
		const descriptor = this.descriptors.getViewContainerById(projectContainer);
		const location = descriptor && this.descriptors.getViewContainerLocation(descriptor);
		return location === ViewContainerLocation.Sidebar ? Parts.SIDEBAR_PART
			: location === ViewContainerLocation.AuxiliaryBar ? Parts.AUXILIARYBAR_PART
				: location === ViewContainerLocation.Panel ? Parts.PANEL_PART : undefined;
	}

	private persistProjectDetachedState(): void {
		try {
			this.layoutStorage?.setItem(projectToolWindowViewModeStorageKey, this.projectToolWindowViewMode);
			this.layoutStorage?.setItem(projectDetachedOpenStorageKey, String(this.projectDetachedOpen));
		} catch { /* Keep the selected view mode for this window. */ }
	}

	private persistProjectDetachedBounds(): void {
		const bounds = this.projectDetachedHost?.auxiliary?.createState().bounds;
		if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
			!Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) return;
		this.projectDetachedBounds = { x: bounds.x!, y: bounds.y!, width: bounds.width!, height: bounds.height! };
		try { this.layoutStorage?.setItem(projectDetachedBoundsStorageKey, JSON.stringify(this.projectDetachedBounds)); }
		catch { /* Keep this window's detached bounds. */ }
	}

	private layoutProjectDetachedHost(host: ProjectDetachedHost): void {
		const rect = host.body.getBoundingClientRect();
		host.treeView.layout(Math.max(0, rect.height), Math.max(0, rect.width));
	}

	private rehostProjectTree(): void {
		const host = this.projectDetachedHost;
		if (!host || this.currentMode() !== 'java') return;
		if (host.mode === 'undock') this.positionUndockProjectHost(host.root);
		host.treeView.show(host.body);
		host.treeView.setVisibility(true);
		const part = this.projectToolPart();
		if (part && this.views.isViewContainerVisible(projectContainer)) this.layout.setPartHidden(true, part);
		this.layoutProjectDetachedHost(host);
	}

	private async openProjectDetachedHost(): Promise<void> {
		if (this.projectDetachedOpening) return this.projectDetachedOpening;
		const opening = this.createProjectDetachedHost();
		this.projectDetachedOpening = opening;
		try { await opening; }
		finally { if (this.projectDetachedOpening === opening) this.projectDetachedOpening = undefined; }
	}

	private positionUndockProjectHost(shell: HTMLElement): void {
		const dockPart = this.projectToolPart();
		if (!dockPart) return;
		const sideBarRight = this.layout.getSideBarPosition() === Position.RIGHT;
		const right = dockPart === Parts.SIDEBAR_PART ? sideBarRight
			: dockPart === Parts.AUXILIARYBAR_PART ? !sideBarRight : false;
		shell.classList.toggle('rb-project-detached-right', right);
		shell.classList.toggle('rb-project-detached-bottom', dockPart === Parts.PANEL_PART);
		const size = this.layout.getSize(dockPart);
		shell.style.width = dockPart === Parts.PANEL_PART ? '' : `${Math.max(220, size.width)}px`;
		shell.style.height = dockPart === Parts.PANEL_PART ? `${Math.max(200, size.height)}px` : '';
	}

	private async createProjectDetachedHost(): Promise<void> {
		const mode = this.projectToolWindowViewMode;
		if (mode !== 'undock' && mode !== 'float' && mode !== 'window') return;
		if (this.projectDetachedHost?.mode === mode) {
			this.projectDetachedHost.treeView.focus();
			this.projectDetachedHost.auxiliary?.window.focus();
			return;
		}
		if (this.currentMode() !== 'java') return;
		await this.views.openViewContainer(projectContainer, true);
		await this.views.openView('rocketbrain.project');
		if (this.currentMode() !== 'java' || this.projectToolWindowViewMode !== mode) return;
		const treeView = this.projectTreeView();
		const nativeContainer = treeView?.container as HTMLElement | undefined;
		if (!treeView || !nativeContainer) throw new Error('The Project tree is not ready for a separate view mode.');
		const shell = this.element('section', `rb-project-detached rb-project-${mode}`);
		shell.setAttribute('aria-label', 'Project tool window');
		const header = this.element('header', 'rb-project-detached-header');
		const title = this.element('span', 'rb-project-detached-title');
		title.textContent = 'Project';
		const options = this.element('button', 'rb-project-detached-options codicon codicon-ellipsis');
		options.type = 'button';
		options.setAttribute('aria-label', 'Options for Project');
		options.setAttribute('aria-haspopup', 'menu');
		options.addEventListener('click', () => this.showToolWindowContextMenu(options, 'Project', projectContainer, 'container'));
		const hide = this.element('button', 'rb-project-detached-hide codicon codicon-close');
		hide.type = 'button';
		hide.setAttribute('aria-label', 'Hide Project tool window');
		hide.addEventListener('click', () => void this.hideProjectDetachedHost().catch(error => this.notifications.error(error)));
		header.append(title, hide, options);
		this.renderProjectViewSwitcher(header, true);
		const body = this.element('div', 'rb-project-detached-body');
		shell.append(header, body);
		const dockPart = this.projectToolPart();
		if (mode === 'undock') this.positionUndockProjectHost(shell);
		const listeners = new DisposableStore();
		let auxiliary: IAuxiliaryWindow | undefined;
		try {
			if (mode === 'undock') {
				this.root.append(shell);
				listeners.add({ dispose: () => shell.remove() });
				const resize = () => { if (this.projectDetachedHost?.root === shell) this.layoutProjectDetachedHost(this.projectDetachedHost); };
				this.root.ownerDocument.defaultView!.addEventListener('resize', resize);
				listeners.add({ dispose: () => this.root.ownerDocument.defaultView!.removeEventListener('resize', resize) });
			} else {
				const ownerWindow = this.root.ownerDocument.defaultView!;
				const availableWidth = ownerWindow.screen?.availWidth ?? ownerWindow.innerWidth;
				const availableHeight = ownerWindow.screen?.availHeight ?? ownerWindow.innerHeight;
				auxiliary = await this.auxiliaryWindows.open({
					bounds: this.projectDetachedBounds ?? {
						width: Math.max(300, Math.min(440, availableWidth - 100)),
						height: Math.max(500, Math.min(919, availableHeight - 100)),
					},
					compact: true,
					alwaysOnTop: mode === 'float',
					frameless: mode === 'float',
					nativeTitlebar: mode === 'window',
				});
				const auxiliaryWindow = auxiliary;
				const closeThisWindow = (event: KeyboardEvent) => {
					if (event.key !== 'F4' || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
					event.preventDefault();
					event.stopImmediatePropagation();
					auxiliaryWindow.dispose();
				};
				auxiliaryWindow.window.addEventListener('keydown', closeThisWindow, true);
				listeners.add({ dispose: () => auxiliaryWindow.window.removeEventListener('keydown', closeThisWindow, true) });
				auxiliary.container.classList.add('rb-workbench');
				auxiliary.container.append(shell);
				const auxiliaryStyle = this.element('style', 'rb-workbench-style');
				auxiliaryStyle.textContent = shellStyles;
				auxiliary.container.append(auxiliaryStyle);
				await auxiliary.whenStylesHaveLoaded;
			}
			const originalShow = treeView.show.bind(treeView);
			const originalLayout = treeView.layout.bind(treeView);
			const originalVisibility = treeView.setVisibility.bind(treeView);
			const host: ProjectDetachedHost = {
				mode, treeView, nativeContainer, root: shell, body, auxiliary, listeners,
				restoreTreeMethods: () => {
					treeView.show = originalShow;
					treeView.layout = originalLayout;
					treeView.setVisibility = originalVisibility;
				},
			};
			this.projectDetachedHost = host;
			treeView.show = container => {
				if (container !== body) host.nativeContainer = container as HTMLElement;
				originalShow(this.projectDetachedHost === host ? body : container);
			};
			treeView.layout = (height, width) => {
				if (this.projectDetachedHost !== host) return originalLayout(height, width);
				const rect = body.getBoundingClientRect();
				originalLayout(Math.max(0, rect.height), Math.max(0, rect.width));
			};
			treeView.setVisibility = visible => originalVisibility(this.projectDetachedHost === host ? true : visible);
			originalShow(body);
			if (dockPart && this.layout.isVisible(dockPart) && this.views.isViewContainerVisible(projectContainer)) {
				this.layout.setPartHidden(true, dockPart);
			}
			originalVisibility(true);
			this.layoutProjectDetachedHost(host);
			if (auxiliary) {
				const closeDetachedWindow = () => {
					if (this.projectDetachedHost !== host) return;
					this.projectDetachedOpen = false;
					this.persistProjectDetachedState();
					void this.disposeProjectDetachedHost(false, false).catch(error => this.notifications.error(error));
				};
				listeners.add(auxiliary.onBeforeUnload(closeDetachedWindow));
				listeners.add(auxiliary.onDidLayout(() => this.layoutProjectDetachedHost(host)));
				listeners.add(auxiliary.onUnload(closeDetachedWindow));
			}
			this.projectDetachedOpen = true;
			this.persistProjectDetachedState();
			this.updateToolButtons();
			treeView.focus();
			auxiliary?.window.focus();
		} catch (error) {
			if (this.projectDetachedHost?.root === shell) await this.disposeProjectDetachedHost(true, true);
			else {
				listeners.dispose();
				auxiliary?.dispose();
				shell.remove();
			}
			throw error;
		}
	}

	private async disposeProjectDetachedHost(closeWindow: boolean, reopenDock: boolean): Promise<void> {
		const host = this.projectDetachedHost;
		if (!host) return;
		this.persistProjectDetachedBounds();
		this.projectDetachedHost = undefined;
		this.closeToolWindowMenu?.();
		host.listeners.dispose();
		host.restoreTreeMethods();
		host.treeView.show(host.nativeContainer);
		host.treeView.setVisibility(false);
		host.root.remove();
		if (closeWindow) host.auxiliary?.dispose();
		if (reopenDock) {
			await this.views.openViewContainer(projectContainer, true);
			host.treeView.setVisibility(true);
		}
		this.updateToolButtons();
	}

	private hideProjectDetachedHost(): Promise<void> {
		const next = this.projectDetachedTransition.then(() => this.applyHideProjectDetachedHost());
		this.projectDetachedTransition = next.catch(() => undefined);
		return next;
	}

	private async applyHideProjectDetachedHost(): Promise<void> {
		if (this.projectDetachedOpening) await this.projectDetachedOpening;
		if (!this.projectDetachedHost) return;
		this.projectDetachedOpen = false;
		this.persistProjectDetachedState();
		await this.disposeProjectDetachedHost(true, false);
		this.rememberLayout('custom', 'java');
		this.captureModeLayout('java');
	}

	private async focusProjectToolWindow(): Promise<void> {
		this.setProjectRemovedFromSidebar(false);
		if (this.isProjectDetachedMode()) await this.openProjectDetachedHost();
		else await this.commands.executeCommand('rocketbrain.project.focus');
	}

	private setProjectRemovedFromSidebar(removed: boolean): void {
		if (this.projectRemovedFromSidebar === removed) return;
		this.projectRemovedFromSidebar = removed;
		try { this.layoutStorage?.setItem(projectRemovedFromSidebarStorageKey, String(removed)); }
		catch { /* The current window still reflects the change without profile storage. */ }
		this.updateToolButtons();
	}

	private async removeProjectFromSidebar(): Promise<void> {
		if (this.projectDetachedHost) await this.hideProjectDetachedHost();
		if (this.views.isViewContainerVisible(projectContainer)) this.views.closeViewContainer(projectContainer);
		this.setProjectRemovedFromSidebar(true);
		this.rememberLayout('custom', 'java');
		this.captureModeLayout('java');
	}

	private databaseTreeView(): ITreeView | undefined {
		const views = Registry.as<IViewsRegistry>('workbench.registry.view');
		return (views.getView('rocketbrain.databases') as ITreeViewDescriptor | null)?.treeView;
	}

	private updateDatabaseQuickStart(): void {
		const visible = this.currentMode() === 'database' &&
			this.context.getContextKeyValue('rocketbrain.databaseQuickStart') === true;
		if (!visible) {
			this.databaseQuickStart?.parentElement?.classList.remove('rb-database-quick-start-host');
			this.databaseQuickStart?.remove();
			return;
		}
		const container = this.databaseTreeView()?.container as HTMLElement | undefined;
		if (!container) return;
		if (!this.databaseQuickStart) {
			const overlay = this.element('section', 'rb-database-quick-start');
			overlay.setAttribute('aria-label', 'Create a data source');
			const addGroup = (heading: string, entries: readonly { label: string; icon: string;
				command?: string; engine?: string; reason?: string }[]) => {
				const group = this.element('section', 'rb-database-quick-start-group');
				group.setAttribute('aria-label', heading);
				const title = this.element('h3', 'rb-database-quick-start-heading');
				title.textContent = heading;
				group.append(title);
				for (const entry of entries) {
					const button = this.button({ label: entry.label, icon: entry.icon,
						...(entry.command ? { run: () => this.commands.executeCommand(entry.command!,
							...(entry.engine ? [{ engine: entry.engine }] : [])) } : { enabled: () => false }) });
					button.classList.add('rb-database-quick-start-button');
					button.dataset.quickSource = entry.label;
					if (entry.reason) button.title = entry.reason;
					if (entry.label === 'All Data Sources') {
						const arrow = this.element('span', 'codicon codicon-chevron-right rb-database-quick-start-arrow');
						arrow.setAttribute('aria-hidden', 'true');
						button.append(arrow);
					}
					group.append(button);
				}
				overlay.append(group);
			};
			addGroup('Create Data Source', [
				{ label: 'PostgreSQL', icon: 'database', command: 'rocketbrain.desktop.dataSourcesDialog', engine: 'PostgreSQL' },
				{ label: 'MySQL', icon: 'database', command: 'rocketbrain.desktop.dataSourcesDialog', engine: 'MySQL' },
				{ label: 'Microsoft SQL Server', icon: 'database', command: 'rocketbrain.desktop.dataSourcesDialog', engine: 'Microsoft SQL Server' },
				{ label: 'All Data Sources', icon: 'ellipsis', command: 'rocketbrain.desktop.allDataSourcesMenu' },
			]);
			addGroup('Connect to Cloud Provider', [
				{ label: 'Google Cloud', icon: 'cloud', reason: 'Cloud provider discovery is not implemented.' },
				{ label: 'AWS', icon: 'cloud', reason: 'Cloud provider discovery is not implemented.' },
				{ label: 'Azure Cloud Explorer', icon: 'cloud', reason: 'Cloud provider discovery is not implemented.' },
			]);
			addGroup('Explore Demo Databases', [
				{ label: 'Demo PostgreSQL', icon: 'database', reason: 'This ready-to-use demo database is not bundled.' },
				{ label: 'Demo MySQL', icon: 'database', reason: 'This ready-to-use demo database is not bundled.' },
				{ label: 'Demo SQLite', icon: 'database', command: 'rocketbrain.connections.demoSqlite' },
			]);
			overlay.hidden = true;
			this.databaseQuickStart = overlay;
		}
		if (this.databaseQuickStart.parentElement !== container) container.append(this.databaseQuickStart);
		this.databaseQuickStart.hidden = false;
		container.classList.add('rb-database-quick-start-host');
	}

	private openDatabaseTableOnDoubleClick(event: MouseEvent): void {
		if (event.button !== 0 || this.currentMode() !== 'database' ||
			this.views.getFocusedView()?.id !== 'rocketbrain.databases' ||
			this.context.getContextKeyValue('isWorkspaceTrusted') !== true ||
			this.context.getContextKeyValue('rocketbrain.databaseObjectDataSelected') !== true) return;
		const target = event.target as HTMLElement | null;
		const row = target?.closest?.('.monaco-list-row');
		if (!row || row.getAttribute('aria-selected') !== 'true' ||
			!row.querySelector('.custom-view-tree-node-item-icon.codicon-table, .custom-view-tree-node-item-icon.codicon-eye') ||
			target.closest('.monaco-tl-twistie, .actions, [role="button"]')) return;
		void this.commands.executeCommand('rocketbrain.openSelectedTable')
			.catch(error => this.notifications.error(error));
	}

	private databaseToolPart(): ToolWindowPart | undefined {
		const descriptor = this.descriptors.getViewContainerById(databaseContainer);
		const location = descriptor && this.descriptors.getViewContainerLocation(descriptor);
		return location === ViewContainerLocation.Sidebar ? Parts.SIDEBAR_PART
			: location === ViewContainerLocation.AuxiliaryBar ? Parts.AUXILIARYBAR_PART
				: location === ViewContainerLocation.Panel ? Parts.PANEL_PART : undefined;
	}

	private isDatabaseDetachedMode(): boolean {
		return this.databaseToolWindowViewMode === 'undock' ||
			this.databaseToolWindowViewMode === 'float' || this.databaseToolWindowViewMode === 'window';
	}

	private persistDatabaseDetachedState(): void {
		try {
			this.layoutStorage?.setItem(databaseToolWindowViewModeStorageKey, this.databaseToolWindowViewMode);
			this.layoutStorage?.setItem(databaseDetachedOpenStorageKey, String(this.databaseDetachedOpen));
		} catch { /* Keep this window's selected mode. */ }
	}

	private persistDatabaseDetachedBounds(): void {
		const bounds = this.databaseDetachedHost?.auxiliary?.createState().bounds;
		if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
			!Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) return;
		this.databaseDetachedBounds = { x: bounds.x!, y: bounds.y!, width: bounds.width!, height: bounds.height! };
		try { this.layoutStorage?.setItem(databaseDetachedBoundsStorageKey, JSON.stringify(this.databaseDetachedBounds)); }
		catch { /* Keep this window's detached bounds. */ }
	}

	private layoutDatabaseDetachedHost(host: ProjectDetachedHost): void {
		const rect = host.body.getBoundingClientRect();
		host.treeView.layout(Math.max(0, rect.height), Math.max(0, rect.width));
	}

	private positionUndockDatabaseHost(shell: HTMLElement): void {
		const dockPart = this.databaseToolPart();
		if (!dockPart) return;
		const sideBarRight = this.layout.getSideBarPosition() === Position.RIGHT;
		const right = dockPart === Parts.SIDEBAR_PART ? sideBarRight
			: dockPart === Parts.AUXILIARYBAR_PART ? !sideBarRight : false;
		shell.classList.toggle('rb-project-detached-right', right);
		shell.classList.toggle('rb-project-detached-bottom', dockPart === Parts.PANEL_PART);
		const size = this.layout.getSize(dockPart);
		shell.style.width = dockPart === Parts.PANEL_PART ? '' : `${Math.max(220, size.width)}px`;
		shell.style.height = dockPart === Parts.PANEL_PART ? `${Math.max(200, size.height)}px` : '';
	}

	private rehostDatabaseTree(): void {
		const host = this.databaseDetachedHost;
		if (!host || this.currentMode() !== 'database') return;
		if (host.mode === 'undock') this.positionUndockDatabaseHost(host.root);
		host.treeView.show(host.body);
		host.treeView.setVisibility(true);
		const part = this.databaseToolPart();
		if (part && this.views.isViewContainerVisible(databaseContainer)) this.layout.setPartHidden(true, part);
		this.layoutDatabaseDetachedHost(host);
	}

	private setDatabaseToolWindowViewMode(mode: ProjectToolWindowViewMode): Promise<void> {
		const next = this.databaseDetachedTransition.then(() => this.applyDatabaseToolWindowViewMode(mode));
		this.databaseDetachedTransition = next.catch(() => undefined);
		return next;
	}

	private async applyDatabaseToolWindowViewMode(mode: ProjectToolWindowViewMode): Promise<void> {
		if (this.databaseDetachedOpening) await this.databaseDetachedOpening;
		const previousMode = this.databaseToolWindowViewMode;
		const previousOpen = this.databaseDetachedOpen;
		if (this.databaseDetachedHost) await this.disposeDatabaseDetachedHost(true, false);
		this.databaseToolWindowViewMode = mode;
		this.databaseDetachedOpen = this.isDatabaseDetachedMode();
		try {
			if (this.databaseDetachedOpen) await this.openDatabaseDetachedHost();
			else {
				await this.views.openViewContainer(databaseContainer, true);
				this.databaseTreeView()?.setVisibility(true);
			}
		} catch (error) {
			this.databaseToolWindowViewMode = previousMode;
			this.databaseDetachedOpen = previousOpen;
			try {
				if (previousOpen && this.isDatabaseDetachedMode()) await this.openDatabaseDetachedHost();
				else {
					await this.views.openViewContainer(databaseContainer, true);
					this.databaseTreeView()?.setVisibility(true);
				}
			} catch {
				this.databaseToolWindowViewMode = 'dock-pinned';
				this.databaseDetachedOpen = false;
				await this.views.openViewContainer(databaseContainer, true);
				this.databaseTreeView()?.setVisibility(true);
			}
			this.persistDatabaseDetachedState();
			this.captureModeLayout('database');
			throw error;
		}
		this.persistDatabaseDetachedState();
		this.rememberLayout('custom', 'database');
		this.captureModeLayout('database');
		this.updateToolButtons();
	}

	private async openDatabaseDetachedHost(): Promise<void> {
		if (this.databaseDetachedOpening) return this.databaseDetachedOpening;
		const opening = this.createDatabaseDetachedHost();
		this.databaseDetachedOpening = opening;
		try { await opening; }
		finally { if (this.databaseDetachedOpening === opening) this.databaseDetachedOpening = undefined; }
	}

	private async createDatabaseDetachedHost(): Promise<void> {
		const mode = this.databaseToolWindowViewMode;
		if (mode !== 'undock' && mode !== 'float' && mode !== 'window') return;
		if (this.databaseDetachedHost?.mode === mode) {
			this.databaseDetachedHost.treeView.focus();
			this.databaseDetachedHost.auxiliary?.window.focus();
			return;
		}
		if (this.currentMode() !== 'database') return;
		await this.views.openViewContainer(databaseContainer, true);
		await this.views.openView('rocketbrain.databases');
		if (this.currentMode() !== 'database' || this.databaseToolWindowViewMode !== mode) return;
		const treeView = this.databaseTreeView();
		const nativeContainer = treeView?.container as HTMLElement | undefined;
		if (!treeView || !nativeContainer) throw new Error('Database Explorer is not ready for a separate view mode.');
		const shell = this.element('section', `rb-project-detached rb-project-${mode} rb-database-detached`);
		shell.setAttribute('aria-label', 'Database Explorer tool window');
		const header = this.element('header', 'rb-project-detached-header');
		const title = this.element('span', 'rb-project-detached-title');
		title.textContent = 'Database Explorer';
		const options = this.element('button', 'rb-project-detached-options codicon codicon-ellipsis');
		options.type = 'button';
		options.setAttribute('aria-label', 'Options for Database Explorer');
		options.setAttribute('aria-haspopup', 'menu');
		options.addEventListener('click', () => this.showToolWindowContextMenu(options, 'Database Explorer', databaseContainer, 'container'));
		const hide = this.element('button', 'rb-project-detached-hide codicon codicon-close');
		hide.type = 'button';
		hide.setAttribute('aria-label', 'Hide Database Explorer tool window');
		hide.addEventListener('click', () => void this.hideDatabaseDetachedHost().catch(error => this.notifications.error(error)));
		header.append(title, hide, options);
		const body = this.element('div', 'rb-project-detached-body');
		shell.append(header, body);
		const dockPart = this.databaseToolPart();
		if (mode === 'undock') this.positionUndockDatabaseHost(shell);
		const listeners = new DisposableStore();
		let auxiliary: IAuxiliaryWindow | undefined;
		try {
			if (mode === 'undock') {
				this.root.append(shell);
				listeners.add({ dispose: () => shell.remove() });
				const resize = () => { if (this.databaseDetachedHost?.root === shell) this.layoutDatabaseDetachedHost(this.databaseDetachedHost); };
				this.root.ownerDocument.defaultView!.addEventListener('resize', resize);
				listeners.add({ dispose: () => this.root.ownerDocument.defaultView!.removeEventListener('resize', resize) });
			} else {
				const ownerWindow = this.root.ownerDocument.defaultView!;
				const availableWidth = ownerWindow.screen?.availWidth ?? ownerWindow.innerWidth;
				const availableHeight = ownerWindow.screen?.availHeight ?? ownerWindow.innerHeight;
				auxiliary = await this.auxiliaryWindows.open({
					bounds: this.databaseDetachedBounds ?? {
						width: Math.max(300, Math.min(440, availableWidth - 100)),
						height: Math.max(500, Math.min(919, availableHeight - 100)),
					},
					compact: true,
					alwaysOnTop: mode === 'float',
					frameless: mode === 'float',
					nativeTitlebar: mode === 'window',
				});
				const auxiliaryWindow = auxiliary;
				const closeThisWindow = (event: KeyboardEvent) => {
					if (event.key !== 'F4' || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
					event.preventDefault();
					event.stopImmediatePropagation();
					auxiliaryWindow.dispose();
				};
				auxiliaryWindow.window.addEventListener('keydown', closeThisWindow, true);
				listeners.add({ dispose: () => auxiliaryWindow.window.removeEventListener('keydown', closeThisWindow, true) });
				auxiliary.container.classList.add('rb-workbench');
				auxiliary.container.append(shell);
				const doubleClick = (event: MouseEvent) => this.openDatabaseTableOnDoubleClick(event);
				auxiliary.container.addEventListener('dblclick', doubleClick, true);
				listeners.add({ dispose: () => auxiliaryWindow.container.removeEventListener('dblclick', doubleClick, true) });
				const auxiliaryStyle = this.element('style', 'rb-workbench-style');
				auxiliaryStyle.textContent = shellStyles;
				auxiliary.container.append(auxiliaryStyle);
				await auxiliary.whenStylesHaveLoaded;
			}
			const originalShow = treeView.show.bind(treeView);
			const originalLayout = treeView.layout.bind(treeView);
			const originalVisibility = treeView.setVisibility.bind(treeView);
			const host: ProjectDetachedHost = {
				mode, treeView, nativeContainer, root: shell, body, auxiliary, listeners,
				restoreTreeMethods: () => {
					treeView.show = originalShow;
					treeView.layout = originalLayout;
					treeView.setVisibility = originalVisibility;
				},
			};
			this.databaseDetachedHost = host;
			treeView.show = container => {
				if (container !== body) host.nativeContainer = container as HTMLElement;
				originalShow(this.databaseDetachedHost === host ? body : container);
			};
			treeView.layout = (height, width) => {
				if (this.databaseDetachedHost !== host) return originalLayout(height, width);
				const rect = body.getBoundingClientRect();
				originalLayout(Math.max(0, rect.height), Math.max(0, rect.width));
			};
			treeView.setVisibility = visible => originalVisibility(this.databaseDetachedHost === host ? true : visible);
			originalShow(body);
			if (dockPart && this.layout.isVisible(dockPart) && this.views.isViewContainerVisible(databaseContainer)) {
				this.layout.setPartHidden(true, dockPart);
			}
			originalVisibility(true);
			this.layoutDatabaseDetachedHost(host);
			if (auxiliary) {
				const closeDetachedWindow = () => {
					if (this.databaseDetachedHost !== host) return;
					this.databaseDetachedOpen = false;
					this.persistDatabaseDetachedState();
					void this.disposeDatabaseDetachedHost(false, false).catch(error => this.notifications.error(error));
				};
				listeners.add(auxiliary.onBeforeUnload(closeDetachedWindow));
				listeners.add(auxiliary.onDidLayout(() => this.layoutDatabaseDetachedHost(host)));
				listeners.add(auxiliary.onUnload(closeDetachedWindow));
			}
			this.databaseDetachedOpen = true;
			this.persistDatabaseDetachedState();
			this.updateToolButtons();
			treeView.focus();
			auxiliary?.window.focus();
		} catch (error) {
			if (this.databaseDetachedHost?.root === shell) await this.disposeDatabaseDetachedHost(true, true);
			else {
				listeners.dispose();
				auxiliary?.dispose();
				shell.remove();
			}
			throw error;
		}
	}

	private async disposeDatabaseDetachedHost(closeWindow: boolean, reopenDock: boolean): Promise<void> {
		const host = this.databaseDetachedHost;
		if (!host) return;
		this.persistDatabaseDetachedBounds();
		this.databaseDetachedHost = undefined;
		this.closeToolWindowMenu?.();
		host.listeners.dispose();
		host.restoreTreeMethods();
		host.treeView.show(host.nativeContainer);
		host.treeView.setVisibility(false);
		host.root.remove();
		if (closeWindow) host.auxiliary?.dispose();
		if (reopenDock) {
			await this.views.openViewContainer(databaseContainer, true);
			host.treeView.setVisibility(true);
		}
		this.updateToolButtons();
	}

	private hideDatabaseDetachedHost(): Promise<void> {
		const next = this.databaseDetachedTransition.then(() => this.applyHideDatabaseDetachedHost());
		this.databaseDetachedTransition = next.catch(() => undefined);
		return next;
	}

	private async applyHideDatabaseDetachedHost(): Promise<void> {
		if (this.databaseDetachedOpening) await this.databaseDetachedOpening;
		if (!this.databaseDetachedHost) return;
		this.databaseDetachedOpen = false;
		this.persistDatabaseDetachedState();
		await this.disposeDatabaseDetachedHost(true, false);
		this.rememberLayout('custom', 'database');
		this.captureModeLayout('database');
	}

	private isRunDetachedMode(): boolean {
		return this.runToolWindowViewMode === 'undock' ||
			this.runToolWindowViewMode === 'float' || this.runToolWindowViewMode === 'window';
	}

	private persistRunDetachedState(): void {
		try {
			this.layoutStorage?.setItem(runToolWindowViewModeStorageKey, this.runToolWindowViewMode);
			this.layoutStorage?.setItem(runDetachedOpenStorageKey, String(this.runDetachedOpen));
		} catch { /* Keep this window's selected Run mode. */ }
	}

	private persistRunDetachedBounds(): void {
		const bounds = this.runDetachedHost?.auxiliary?.createState().bounds;
		if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
			!Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) return;
		this.runDetachedBounds = { x: bounds.x!, y: bounds.y!, width: bounds.width!, height: bounds.height! };
		try { this.layoutStorage?.setItem(runDetachedBoundsStorageKey, JSON.stringify(this.runDetachedBounds)); }
		catch { /* Keep this window's detached bounds. */ }
	}

	private positionUndockRunHost(shell: HTMLElement): void {
		const part = this.toolPartForContainer(javaRunContainer);
		if (!part) return;
		const sideBarRight = this.layout.getSideBarPosition() === Position.RIGHT;
		const right = part === Parts.SIDEBAR_PART ? sideBarRight
			: part === Parts.AUXILIARYBAR_PART ? !sideBarRight : false;
		shell.classList.toggle('rb-project-detached-right', right);
		shell.classList.toggle('rb-project-detached-bottom', part === Parts.PANEL_PART);
		const size = this.layout.getSize(part);
		shell.style.width = part === Parts.PANEL_PART ? '' : `${Math.max(220, size.width)}px`;
		shell.style.height = part === Parts.PANEL_PART ? `${Math.max(200, size.height)}px` : '';
	}

	private renderRunDetachedHost(host: RunDetachedHost, snapshot: RunDetachedSnapshot): void {
		if (this.runDetachedHost !== host || !Array.isArray(snapshot.sessions)) return;
		host.snapshot = snapshot;
		const rows = snapshot.sessions.filter(row => typeof row.id === 'string' && typeof row.label === 'string' &&
			typeof row.state === 'string' && typeof row.output === 'string');
		const previous = host.selectedId;
		const selectedId = rows.some(row => row.id === previous) ? previous
			: rows.some(row => row.id === snapshot.preferred) ? snapshot.preferred : rows[0]?.id;
		host.selectedId = selectedId;
		host.sessions.replaceChildren(...rows.map(row => {
			const option = this.element('option', '');
			option.value = row.id;
			option.textContent = `${row.label} · ${row.state}`;
			return option;
		}));
		host.sessions.value = selectedId ?? '';
		const active = rows.find(row => row.id === selectedId);
		host.status.textContent = active ? `${active.label} · ${active.state}` : 'No Java session selected';
		const output = host.output as HTMLElement & { scrollHeight?: number; scrollTop?: number; clientHeight?: number };
		const nearEnd = typeof output.scrollHeight === 'number' && typeof output.scrollTop === 'number' &&
			typeof output.clientHeight === 'number' && output.scrollHeight - output.scrollTop - output.clientHeight < 3;
		output.textContent = active?.output ?? '';
		if (nearEnd || previous !== selectedId) output.scrollTop = output.scrollHeight ?? 0;
		host.stop.disabled = !active?.canStop;
		host.rerun.disabled = !active?.canRerun;
	}

	private async pollRunDetachedHost(host: RunDetachedHost): Promise<void> {
		if (this.runDetachedHost !== host || host.refreshing) return;
		host.refreshing = true;
		try {
			const snapshot = await this.commands.executeCommand<RunDetachedSnapshot>(
				'rocketbrain.java.runTool.snapshot', { afterRevision: host.revision });
			if (this.runDetachedHost !== host) return;
			if (!snapshot || !Number.isInteger(snapshot.revision)) throw new Error('Run session state is unavailable.');
			if (!snapshot.unchanged) {
				if (!Array.isArray(snapshot.sessions)) throw new Error('Run session state is incomplete.');
				host.revision = snapshot.revision;
				this.renderRunDetachedHost(host, snapshot);
			}
		} catch {
			if (this.runDetachedHost === host) {
				host.status.textContent = 'Run session state is unavailable.';
				host.stop.disabled = true;
				host.rerun.disabled = true;
				host.revision = undefined;
			}
		} finally {
			host.refreshing = false;
			if (this.runDetachedHost === host) {
				const window = this.root.ownerDocument.defaultView!;
				host.timer = window.setTimeout(() => { void this.pollRunDetachedHost(host); }, 150);
			}
		}
	}

	private setRunToolWindowViewMode(mode: ProjectToolWindowViewMode): Promise<void> {
		const next = this.runDetachedTransition.then(() => this.applyRunToolWindowViewMode(mode));
		this.runDetachedTransition = next.catch(() => undefined);
		return next;
	}

	private async applyRunToolWindowViewMode(mode: ProjectToolWindowViewMode): Promise<void> {
		if (this.runDetachedOpening) await this.runDetachedOpening;
		const previousMode = this.runToolWindowViewMode;
		const previousOpen = this.runDetachedOpen;
		if (this.runDetachedHost) await this.disposeRunDetachedHost(true, false);
		this.runToolWindowViewMode = mode;
		this.runDetachedOpen = this.isRunDetachedMode();
		try {
			if (this.runDetachedOpen) await this.openRunDetachedHost();
			else {
				await this.views.openViewContainer(javaRunContainer, true);
				await this.views.openView('rocketbrain.java.runTool');
			}
		} catch (error) {
			this.runToolWindowViewMode = previousMode;
			this.runDetachedOpen = previousOpen;
			try {
				if (previousOpen && this.isRunDetachedMode()) await this.openRunDetachedHost();
				else {
					await this.views.openViewContainer(javaRunContainer, true);
					await this.views.openView('rocketbrain.java.runTool');
				}
			} catch {
				this.runToolWindowViewMode = 'dock-pinned';
				this.runDetachedOpen = false;
				await this.views.openViewContainer(javaRunContainer, true);
			}
			this.persistRunDetachedState();
			this.captureModeLayout('java');
			throw error;
		}
		this.persistRunDetachedState();
		this.rememberLayout('custom', 'java');
		this.captureModeLayout('java');
		this.updateToolButtons();
	}

	private async openRunDetachedHost(): Promise<void> {
		if (this.runDetachedOpening) return this.runDetachedOpening;
		const opening = this.createRunDetachedHost();
		this.runDetachedOpening = opening;
		try { await opening; }
		finally { if (this.runDetachedOpening === opening) this.runDetachedOpening = undefined; }
	}

	private async createRunDetachedHost(): Promise<void> {
		const mode = this.runToolWindowViewMode;
		if (mode !== 'undock' && mode !== 'float' && mode !== 'window') return;
		if (this.runDetachedHost?.mode === mode) {
			this.runDetachedHost.sessions.focus();
			this.runDetachedHost.auxiliary?.window.focus();
			return;
		}
		if (this.currentMode() !== 'java') return;
		await this.views.openViewContainer(javaRunContainer, true);
		await this.views.openView('rocketbrain.java.runTool');
		if (this.currentMode() !== 'java' || this.runToolWindowViewMode !== mode) return;
		const initial = await this.commands.executeCommand<RunDetachedSnapshot>('rocketbrain.java.runTool.snapshot');
		if (!initial || !Number.isInteger(initial.revision) || !Array.isArray(initial.sessions)) {
			throw new Error('The live Run session bridge is not ready.');
		}
		if (this.currentMode() !== 'java' || this.runToolWindowViewMode !== mode) return;
		const shell = this.element('section', `rb-project-detached rb-project-${mode} rb-run-detached`);
		shell.setAttribute('aria-label', 'Run tool window');
		const header = this.element('header', 'rb-project-detached-header');
		const title = this.element('span', 'rb-project-detached-title'); title.textContent = 'Run';
		const options = this.element('button', 'rb-project-detached-options codicon codicon-ellipsis');
		options.type = 'button'; options.setAttribute('aria-label', 'Options for Run');
		options.setAttribute('aria-haspopup', 'menu');
		options.addEventListener('click', () => this.showToolWindowContextMenu(options, 'Run', javaRunContainer, 'container'));
		const hide = this.element('button', 'rb-project-detached-hide codicon codicon-close');
		hide.type = 'button'; hide.setAttribute('aria-label', 'Hide Run tool window');
		hide.addEventListener('click', () => void this.hideRunDetachedHost().catch(error => this.notifications.error(error)));
		header.append(title, hide, options);
		const body = this.element('div', 'rb-project-detached-body rb-run-detached-body');
		const list = this.element('section', 'rb-run-detached-list');
		const heading = this.element('h2', ''); heading.textContent = 'Run sessions';
		const sessionsLabel = this.element('label', ''); sessionsLabel.textContent = 'Applications';
		const sessions = this.element('select', 'rb-run-detached-sessions');
		sessions.setAttribute('aria-label', 'Applications'); sessions.size = 5;
		sessionsLabel.append(sessions);
		const stop = this.element('button', 'rb-run-detached-action'); stop.type = 'button'; stop.textContent = 'Stop session';
		const rerun = this.element('button', 'rb-run-detached-action'); rerun.type = 'button'; rerun.textContent = 'Rerun';
		list.append(heading, sessionsLabel, stop, rerun);
		const console = this.element('section', 'rb-run-detached-console');
		const outputHeading = this.element('h2', ''); outputHeading.textContent = 'Output';
		const status = this.element('div', 'rb-run-detached-status'); status.setAttribute('role', 'status');
		const focus = this.element('button', 'rb-run-detached-action'); focus.type = 'button'; focus.textContent = 'Console';
		const output = this.element('pre', 'rb-run-detached-output');
		output.setAttribute('aria-label', 'Application output'); output.setAttribute('tabindex', '0');
		console.append(outputHeading, status, focus, output);
		body.append(list, console); shell.append(header, body);
		const listeners = new DisposableStore();
		let auxiliary: IAuxiliaryWindow | undefined;
		try {
			if (mode === 'undock') {
				this.positionUndockRunHost(shell);
				this.root.append(shell);
				listeners.add({ dispose: () => shell.remove() });
			} else {
				const ownerWindow = this.root.ownerDocument.defaultView!;
				const availableWidth = ownerWindow.screen?.availWidth ?? ownerWindow.innerWidth;
				const availableHeight = ownerWindow.screen?.availHeight ?? ownerWindow.innerHeight;
				auxiliary = await this.auxiliaryWindows.open({
					bounds: this.runDetachedBounds ?? {
						width: Math.max(500, Math.min(880, availableWidth - 100)),
						height: Math.max(300, Math.min(620, availableHeight - 100)),
					},
					compact: true, alwaysOnTop: mode === 'float', frameless: mode === 'float',
					nativeTitlebar: mode === 'window',
				});
				const auxiliaryWindow = auxiliary;
				const closeThisWindow = (event: KeyboardEvent) => {
					if (event.key !== 'F4' || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
					event.preventDefault(); event.stopImmediatePropagation(); auxiliaryWindow.dispose();
				};
				auxiliaryWindow.window.addEventListener('keydown', closeThisWindow, true);
				listeners.add({ dispose: () => auxiliaryWindow.window.removeEventListener('keydown', closeThisWindow, true) });
				auxiliary.container.classList.add('rb-workbench');
				auxiliary.container.append(shell);
				const style = this.element('style', 'rb-workbench-style'); style.textContent = shellStyles;
				auxiliary.container.append(style);
				await auxiliary.whenStylesHaveLoaded;
			}
			const host: RunDetachedHost = { mode, root: shell, auxiliary, listeners,
				sessions, status, output, stop, rerun, revision: initial.revision };
			this.runDetachedHost = host;
			sessions.addEventListener('change', () => {
				host.selectedId = sessions.value;
				if (host.snapshot) this.renderRunDetachedHost(host, host.snapshot);
			});
			const action = async (kind: 'stop' | 'rerun') => {
				const id = host.selectedId;
				if (!id || this.runDetachedHost !== host) return;
				const current = host.snapshot?.sessions?.find(row => row.id === id);
				if (!current || (kind === 'stop' ? !current.canStop : !current.canRerun)) return;
				try {
					await this.commands.executeCommand('rocketbrain.java.runTool.action', { action: kind, id });
					host.revision = undefined;
				} catch (error) { this.notifications.error(error); }
			};
			stop.addEventListener('click', () => { void action('stop'); });
			rerun.addEventListener('click', () => { void action('rerun'); });
			focus.addEventListener('click', () => output.focus());
			this.renderRunDetachedHost(host, initial);
			if (auxiliary) {
				const closeDetachedWindow = () => {
					if (this.runDetachedHost !== host) return;
					this.runDetachedOpen = false;
					this.persistRunDetachedState();
					void this.disposeRunDetachedHost(false, false).catch(error => this.notifications.error(error));
				};
				listeners.add(auxiliary.onBeforeUnload(closeDetachedWindow));
				listeners.add(auxiliary.onUnload(closeDetachedWindow));
			}
			this.runDetachedOpen = true;
			this.persistRunDetachedState();
			const window = this.root.ownerDocument.defaultView!;
			host.timer = window.setTimeout(() => { void this.pollRunDetachedHost(host); }, 150);
			this.layout.setPartHidden(true, this.toolPartForContainer(javaRunContainer) ?? Parts.PANEL_PART);
			this.updateToolButtons();
			sessions.focus(); auxiliary?.window.focus();
		} catch (error) {
			if (this.runDetachedHost?.root === shell) await this.disposeRunDetachedHost(true, true);
			else { listeners.dispose(); auxiliary?.dispose(); shell.remove(); }
			throw error;
		}
	}

	private async disposeRunDetachedHost(closeWindow: boolean, reopenDock: boolean): Promise<void> {
		const host = this.runDetachedHost;
		if (!host) return;
		this.persistRunDetachedBounds();
		this.runDetachedHost = undefined;
		this.closeToolWindowMenu?.();
		if (host.timer !== undefined) this.root.ownerDocument.defaultView!.clearTimeout(host.timer);
		host.listeners.dispose();
		host.root.remove();
		if (closeWindow) host.auxiliary?.dispose();
		if (reopenDock) {
			await this.views.openViewContainer(javaRunContainer, true);
			await this.views.openView('rocketbrain.java.runTool');
		}
		this.updateToolButtons();
	}

	private hideRunDetachedHost(): Promise<void> {
		const next = this.runDetachedTransition.then(() => this.applyHideRunDetachedHost());
		this.runDetachedTransition = next.catch(() => undefined);
		return next;
	}

	private async applyHideRunDetachedHost(): Promise<void> {
		if (this.runDetachedOpening) await this.runDetachedOpening;
		if (!this.runDetachedHost) return;
		this.runDetachedOpen = false;
		this.persistRunDetachedState();
		await this.disposeRunDetachedHost(true, false);
		this.rememberLayout('custom', 'java');
		this.captureModeLayout('java');
	}

	private async focusLastTool(): Promise<void> {
		const previous = this.lastTools.get(this.currentMode());
		if (previous && this.descriptors.getViewContainerById(previous)) {
			if (previous === javaRunContainer && this.isRunDetachedMode()) await this.openRunDetachedHost();
			else await this.views.openViewContainer(previous, true);
		}
	}

	private async chooseActiveToolViewMode(): Promise<void> {
		const focused = this.focusedToolPart();
		const active = focused && this.activeToolWindowAt(focused);
		const focusedView = this.views.getFocusedView()?.id;
		const candidate = active?.id ?? (this.runDetachedHost ? javaRunContainer
			: focusedView === 'rocketbrain.java.runTool' ? javaRunContainer
			: focusedView === 'rocketbrain.databases' ? databaseContainer
				: focusedView === 'rocketbrain.project' ? projectContainer : this.lastTools.get(this.currentMode()));
		const available = this.currentMode() === 'java' ? [projectContainer, javaRunContainer] : [databaseContainer, resultsContainer];
		const id = candidate && available.includes(candidate) ? candidate
			: this.currentMode() === 'database' ? databaseContainer : projectContainer;
		const label = id === projectContainer ? 'Project' : id === databaseContainer ? 'Database Explorer'
			: id === resultsContainer ? 'Database Output' : 'Run';
		const selected = await this.quickInput.pick((id === resultsContainer ?
			[{ id: 'dock-pinned', label: 'Dock Pinned' }, { id: 'window', label: 'Window' }] : projectToolWindowViewModes)
			.map(option => ({ label: option.label, id: option.id })), {
			placeHolder: `${label} View Mode`,
			ignoreFocusLost: true,
		});
		if (!selected) return;
		if (id === projectContainer) await this.setProjectToolWindowViewMode(selected.id);
		else if (id === databaseContainer) await this.setDatabaseToolWindowViewMode(selected.id);
		else if (id === resultsContainer) await this.setResultToolWindowViewMode(selected.id as 'dock-pinned' | 'window');
		else await this.setRunToolWindowViewMode(selected.id);
	}

	private stretchTool(direction: StretchDirection, part = this.focusedToolPart()): void {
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

	private async openGitConflicts(scm: ISCMService): Promise<void> {
		if (this.closeDialog || this.disposed) return;
		if (this.context.getContextKeyValue('isWorkspaceTrusted') !== true) {
			this.notifications.info('Trust this project to resolve Git conflicts.');
			return;
		}
		type Conflict = { key: string; uri: URI; file: string; path: string; repository: string };
		const conflicts = (): Conflict[] => Array.from(scm.repositories).flatMap(repository => {
			const provider = repository.provider;
			if (provider.providerId !== 'git') return [];
			return provider.groups.filter(group => group.id === 'merge').flatMap(group => group.resources.map(resource => {
				const uri = resource.sourceUri;
				const fullPath = uri.path.replaceAll('\\', '/');
				const rootPath = provider.rootUri?.path.replaceAll('\\', '/').replace(/\/$/, '');
				const relativePath = rootPath && fullPath.toLocaleLowerCase().startsWith(`${rootPath.toLocaleLowerCase()}/`)
					? fullPath.slice(rootPath.length + 1) : fullPath;
				return { key: `${provider.id}\u0000${uri.toString()}`, uri,
					file: fullPath.split('/').pop() || fullPath, path: relativePath,
					repository: provider.name || provider.label || provider.rootUri?.fsPath || 'Repository' };
			}));
		}).sort((a, b) => a.repository.localeCompare(b.repository) || a.path.localeCompare(b.path));
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-conflicts-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-conflicts-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Merge Conflicts');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title'); title.textContent = 'Merge Conflicts';
		const closeButton = this.element('button', 'rb-clone-close'); closeButton.type = 'button';
		closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close');
		header.append(title, closeButton);
		const body = this.element('div', 'rb-conflicts-body');
		const list = this.element('div', 'rb-conflicts-list'); list.setAttribute('role', 'listbox');
		list.setAttribute('aria-label', 'Conflicted files'); body.append(list);
		const footer = this.element('div', 'rb-clone-footer rb-conflicts-footer');
		const status = this.element('span', 'rb-conflicts-status'); status.setAttribute('role', 'status');
		const actions = this.element('div', 'rb-clone-actions');
		const refresh = this.element('button', 'rb-clone-button'); refresh.type = 'button'; refresh.textContent = 'Refresh';
		const cancel = this.element('button', 'rb-clone-button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
		const resolve = this.element('button', 'rb-clone-button rb-clone-primary'); resolve.type = 'button';
		resolve.textContent = 'Resolve Manually';
		actions.append(refresh, cancel, resolve); footer.append(status, actions);
		dialog.append(header, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		const subscriptions = new DisposableStore();
		const watched = new Set<string>();
		let selectedKey: string | undefined;
		let closed = false;
		const finish = () => {
			if (closed) return;
			closed = true; subscriptions.dispose(); this.closeDialog = undefined;
			backdrop.remove(); previous?.focus?.();
		};
		this.closeDialog = finish;
		const select = (key: string) => {
			selectedKey = key;
			for (const child of Array.from(list.children)) {
				if (!(child instanceof HTMLButtonElement)) continue;
				const active = child.dataset.conflictKey === key;
				child.setAttribute('aria-selected', String(active));
				child.classList.toggle('rb-conflicts-row-selected', active);
			}
		};
		const render = () => {
			if (closed) return;
			const rows = conflicts();
			if (!rows.some(row => row.key === selectedKey)) selectedKey = rows[0]?.key;
			list.replaceChildren();
			if (rows.length === 0) {
				const empty = this.element('div', 'rb-conflicts-empty');
				empty.textContent = 'No unresolved Git conflicts.'; list.append(empty);
			} else for (const row of rows) {
				const button = this.element('button', 'rb-conflicts-row'); button.type = 'button';
				button.dataset.conflictKey = row.key;
				button.setAttribute('role', 'option'); button.setAttribute('aria-selected', String(row.key === selectedKey));
				button.classList.toggle('rb-conflicts-row-selected', row.key === selectedKey);
				const file = this.element('span', 'rb-conflicts-file'); file.textContent = row.file;
				const path = this.element('span', 'rb-conflicts-path'); path.textContent = row.path;
				const repository = this.element('span', 'rb-conflicts-repository'); repository.textContent = row.repository;
				button.append(file, path, repository);
				button.addEventListener('click', () => select(row.key));
				button.addEventListener('dblclick', () => { selectedKey = row.key; void openSelected(); });
				button.addEventListener('keydown', event => {
					if (event.key === 'Enter') { event.preventDefault(); selectedKey = row.key; void openSelected(); }
				});
				list.append(button);
			}
			status.textContent = rows.length === 1 ? '1 file with conflicts' : `${rows.length} files with conflicts`;
			resolve.disabled = rows.length === 0;
		};
		const watch = () => {
			for (const repository of scm.repositories) {
				if (repository.provider.providerId !== 'git') continue;
				if (watched.has(repository.id)) continue;
				watched.add(repository.id);
				subscriptions.add(repository.provider.onDidChangeResources(render));
				subscriptions.add(repository.provider.onDidChangeResourceGroups(render));
			}
		};
		const openSelected = async () => {
			const row = conflicts().find(item => item.key === selectedKey);
			if (!row) { render(); return; }
			finish();
			try { await this.commands.executeCommand('git.openMergeEditor', row.uri); }
			catch (error) { this.notifications.error(error); }
		};
		watch();
		subscriptions.add(scm.onDidAddRepository(() => { watch(); render(); }));
		subscriptions.add(scm.onDidRemoveRepository(repository => { watched.delete(repository.id); render(); }));
		closeButton.addEventListener('click', finish);
		cancel.addEventListener('click', finish);
		refresh.addEventListener('click', render);
		resolve.addEventListener('click', () => { void openSelected(); });
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); finish(); }
			if (event.key === 'Tab') {
				const focusable = [closeButton, ...Array.from(list.children).filter((child): child is HTMLButtonElement =>
					child instanceof HTMLButtonElement), refresh, cancel, resolve].filter(button => !button.disabled);
				const first = focusable[0], last = focusable[focusable.length - 1];
				if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
				else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
			}
		});
		render();
		(list.firstElementChild as HTMLElement | null)?.focus?.();
	}

	private openRunAnythingDialog(): void {
		if (this.closeDialog || this.disposed || this.currentMode() !== 'java' ||
			this.context.getContextKeyValue('isWorkspaceTrusted') !== true) return;
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-run-anything-backdrop');
		const dialog = this.element('div', 'rb-run-anything-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Run Anything');
		const heading = this.element('div', 'rb-run-anything-heading');
		const title = this.element('strong', ''); title.textContent = 'Run Anything';
		const contextButton = this.element('button', 'rb-run-anything-context'); contextButton.type = 'button';
		contextButton.setAttribute('aria-label', 'Choose working directory');
		const closeButton = this.element('button', 'rb-clone-close'); closeButton.type = 'button';
		closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close Run Anything');
		heading.append(title, contextButton, closeButton);
		const input = this.element('input', 'rb-run-anything-input'); input.type = 'search';
		input.placeholder = 'Run configuration, task, command or project';
		input.setAttribute('aria-label', 'Run Anything query');
		const results = this.element('div', 'rb-run-anything-results'); results.setAttribute('role', 'listbox');
		results.setAttribute('aria-label', 'Run Anything suggestions');
		const footer = this.element('div', 'rb-run-anything-footer'); footer.setAttribute('role', 'status');
		dialog.append(heading, input, results, footer); backdrop.append(dialog); this.root.append(backdrop);
		type Row = { kind: 'catalog' | 'recent' | 'terminal' | 'action' | 'context'; label: string;
			description?: string; detail?: string; id?: string; catalogKind?: RunAnythingCatalogRow['kind']; contextRoot?: string;
			recent?: { uri: URI; remoteAuthority?: string; workspaceFile: boolean } };
		let catalog: RunAnythingCatalog | undefined;
		let recents: Row[] = [], actions: Row[] = [], rows: Row[] = [], selectedIndex = 0;
		let contextMode = false, selectedDirectory: string | undefined, message = '';
		let loading = true, actionLoading = false, actionRevision = 0, closed = false, opening = false;
		const actionSessionId = `desktop:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 10)}`;
		const closeSelf = () => close(true);
		const close = (restoreFocus: boolean, preserveActionSession = false) => {
			if (closed) return;
			closed = true; backdrop.remove();
			if (this.closeDialog === closeSelf) this.closeDialog = undefined;
			if (!preserveActionSession)
				void this.commands.executeCommand('rocketbrain.searchEverywhere.closeSession', actionSessionId).catch(() => {});
			if (restoreFocus) previous?.focus?.();
		};
		this.closeDialog = closeSelf;
		const contextLabel = () => {
			const chosen = catalog?.directories.find(item => item.contextRoot === selectedDirectory);
			return chosen?.label || catalog?.directories.find(item => item.contextRoot === catalog?.defaultDirectory)?.label ||
				'Current Project';
		};
		const updateContext = () => {
			contextButton.textContent = contextLabel() + ' ▾';
			contextButton.title = 'Working directory: ' + (selectedDirectory || catalog?.defaultDirectory || 'current project');
		};
		const updateFooter = () => {
			footer.textContent = message || (actionLoading ? 'Loading commands…' : loading ? 'Loading suggestions…' : contextMode
				? 'Choose a working directory. Escape returns to suggestions.'
				: rows.length ? 'Enter to run · Shift+Enter to debug · Alt+Enter for current file directory'
					: 'No matching suggestions.');
		};
		const selectIndex = (index: number) => {
			if (!rows.length) return;
			selectedIndex = Math.max(0, Math.min(rows.length - 1, index));
			for (const [position, row] of Array.from(results.children).entries()) {
				row.setAttribute('aria-selected', String(position === selectedIndex));
				row.classList.toggle('rb-run-anything-selected', position === selectedIndex);
			}
			(results.children[selectedIndex] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' });
		};
		const render = () => {
			const query = input.value.trim().toLocaleLowerCase();
			if (contextMode) rows = (catalog?.directories || []).map(item => ({
				kind: 'context', label: item.label, description: item.description,
				detail: item.detail, contextRoot: item.contextRoot }));
			else if (query.startsWith('?')) rows = actions;
			else {
				const projectQuery = query === 'open' ? '' : query.startsWith('open ') ? query.slice(5) : query;
				const projectRows = recents.filter(row => !projectQuery ||
					`${row.label} ${row.detail || ''}`.toLocaleLowerCase().includes(projectQuery)).slice(0, 20);
				const candidates = (query === 'open' || query.startsWith('open ') ? [] : catalog?.rows || [])
					.filter(item => !query || `${item.label} ${item.description} ${item.detail}`.toLocaleLowerCase().includes(query))
					.slice(0, 60).map(item => ({ kind: 'catalog' as const, id: item.id,
						catalogKind: item.kind, label: item.label, description: item.description, detail: item.detail }));
				rows = [...candidates, ...projectRows,
					...(catalog && query && query !== 'open' && !query.startsWith('open ') ?
						[{ kind: 'terminal' as const, label: input.value.trim(),
							description: 'Run command in Terminal' }] : [])];
			}
			selectedIndex = Math.min(selectedIndex, Math.max(0, rows.length - 1));
			results.replaceChildren();
			for (const [index, item] of rows.entries()) {
				const row = this.element('button', 'rb-run-anything-row'); row.type = 'button';
				row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === selectedIndex));
				row.classList.toggle('rb-run-anything-selected', index === selectedIndex);
				const kind = this.element('span', 'rb-run-anything-kind');
				kind.textContent = item.kind === 'recent' ? 'Project' : item.kind === 'context' ? 'Directory'
					: item.kind === 'terminal' || item.kind === 'action' ? 'Command' : 'Run';
				const main = this.element('span', 'rb-run-anything-main');
				const name = this.element('strong', ''); name.textContent = item.label;
				const detail = this.element('small', ''); detail.textContent = item.description || item.detail || '';
				main.append(name, detail); row.append(kind, main);
				row.addEventListener('click', event => {
					selectedIndex = index;
					void openSelected(event?.shiftKey === true, event?.altKey === true);
				});
				results.append(row);
			}
			updateContext(); updateFooter();
		};
		const openSelected = async (debug: boolean, currentFileDirectory: boolean) => {
			const selected = rows[selectedIndex];
			if (!selected || closed || opening) return;
			if (selected.kind === 'context') {
				selectedDirectory = selected.contextRoot; contextMode = false; selectedIndex = 0;
				render(); input.focus(); return;
			}
			if (this.context.getContextKeyValue('isWorkspaceTrusted') !== true) {
				message = 'Trust the workspace before running a command.'; updateFooter(); return;
			}
			if (debug && selected.catalogKind !== 'configuration' && selected.catalogKind !== 'http') {
				message = 'Choose a run configuration or HTTP request for Shift+Enter.'; updateFooter(); return;
			}
			if ((selected.kind === 'catalog' || selected.kind === 'terminal') && !catalog) {
				message = 'Run Anything suggestions are unavailable. Open the popup again.'; updateFooter(); return;
			}
			opening = true;
			close(false, selected.kind === 'action');
			try {
				if (selected.kind === 'recent' && selected.recent) {
					await (selected.recent.remoteAuthority
						? this.openRemoteRecentProject(selected.recent)
						: selected.recent.workspaceFile
							? this.commands.executeCommand('vscode.openFolder', selected.recent.uri)
							: this.commands.executeCommand('rocketbrain.java.openProject', { uri: selected.recent.uri }));
				} else if (selected.kind === 'action') {
					await this.commands.executeCommand('rocketbrain.searchEverywhere.openResult',
						{ sessionId: actionSessionId, id: selected.id });
				}
				else if (catalog) await this.commands.executeCommand('rocketbrain.java.workbench.runAnythingExecute', {
					sessionId: catalog.sessionId, ...(selected.id === undefined
						? { commandLine: selected.label } : { rowId: selected.id }),
					debug, currentFileDirectory, selectedDirectory
				});
			} catch (error) {
				this.notifications.error(error);
			} finally {
				if (selected.kind === 'action')
					void this.commands.executeCommand('rocketbrain.searchEverywhere.closeSession', actionSessionId).catch(() => {});
			}
		};
		const collectActions = async (revision: number, query: string) => {
			try {
				await this.extensions.activateByEvent('onCommand:rocketbrain.searchEverywhere');
				if (closed || revision !== actionRevision) return;
				const response = await this.commands.executeCommand<SearchEverywhereResponse>(
					'rocketbrain.searchEverywhere.collect', { sessionId: actionSessionId, revision,
						query, tab: 'actions', scope: 'project', fileTypes: [], symbolKinds: [], textOptions: {} });
				if (closed || revision !== actionRevision || response?.stale) return;
				actions = (response?.items || []).filter(item => item.type === 'action').map(item => ({
					kind: 'action', id: item.id, label: item.label, description: item.description }));
				message = '';
			} catch (error) {
				if (closed || revision !== actionRevision) return;
				actions = []; message = `Commands could not load: ${String(error)}`;
			} finally {
				if (!closed && revision === actionRevision) { actionLoading = false; selectedIndex = 0; render(); }
			}
		};
		input.addEventListener('input', () => {
			selectedIndex = 0; message = '';
			const query = input.value.trim();
			const revision = ++actionRevision;
			actions = [];
			actionLoading = query.startsWith('?');
			render();
			if (actionLoading) void collectActions(revision, query.slice(1).trim());
		});
		contextButton.addEventListener('click', () => { contextMode = !contextMode; selectedIndex = 0; render(); input.focus(); });
		closeButton.addEventListener('click', closeSelf);
		backdrop.addEventListener('mousedown', event => { if (event.target === backdrop) closeSelf(); });
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') {
				event.preventDefault(); event.stopPropagation();
				if (contextMode) { contextMode = false; selectedIndex = 0; render(); input.focus(); }
				else closeSelf();
			} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault(); event.stopPropagation();
				selectIndex(selectedIndex + (event.key === 'ArrowDown' ? 1 : -1));
			} else if (event.key === 'Enter') {
				event.preventDefault(); event.stopPropagation();
				void openSelected(event.shiftKey, event.altKey);
			} else if (event.key === ' ' && document.activeElement === input && !contextMode &&
				rows[selectedIndex]?.kind === 'catalog' && input.value.trim() &&
				rows[selectedIndex].label.toLocaleLowerCase().startsWith(input.value.trim().toLocaleLowerCase())) {
				event.preventDefault(); event.stopPropagation();
				input.value = rows[selectedIndex].label + ' '; render();
			}
		});
		void Promise.allSettled([
			this.extensions.activateByEvent('onCommand:rocketbrain.java.workbench.runAnything')
				.then(() => this.commands.executeCommand<RunAnythingCatalog>('rocketbrain.java.workbench.runAnythingCatalog')),
			this.workspaces.getRecentlyOpened()
		]).then(([loaded, opened]) => {
			if (closed || this.currentMode() !== 'java') return;
			catalog = loaded.status === 'fulfilled' ? loaded.value : undefined;
			const recentProjects = opened.status === 'fulfilled' ? opened.value.workspaces : [];
			recents = recentProjects.slice(0, 50).map(recent => {
				const uri = 'folderUri' in recent ? recent.folderUri : recent.workspace.configPath;
				const path = uri.fsPath || uri.path;
				return { kind: 'recent' as const,
					label: 'label' in recent && typeof recent.label === 'string' && recent.label
						? recent.label : path.split(/[\\/]/).filter(Boolean).at(-1) || uri.toString(),
					detail: path, recent: { uri, remoteAuthority: recent.remoteAuthority,
						workspaceFile: 'workspace' in recent } };
			});
			loading = false;
			if (!catalog && !recents.length) message = 'Run Anything suggestions could not load.';
			selectedIndex = 0; render();
		});
		updateContext(); updateFooter(); input.focus();
	}

	private openFindFilesDialog(replace: boolean): void {
		if (this.closeDialog || this.disposed || this.currentMode() !== 'java') return;
		const folders = this.workspace.getWorkspace().folders.filter(folder => folder.uri.scheme === 'file');
		if (!folders.length) return;
		const document = this.root.ownerDocument;
		const window = document.defaultView!;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-find-files-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-find-files-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', replace ? 'Replace in Files' : 'Find in Files');
		const heading = this.element('div', 'rb-find-files-heading');
		const title = this.element('strong', ''); title.textContent = replace ? 'Replace in Files' : 'Find in Files';
		const closeButton = this.element('button', 'rb-clone-close'); closeButton.type = 'button';
		closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close Find in Files');
		heading.append(title, closeButton);
		const form = this.element('div', 'rb-find-files-form');
		const searchInput = this.element('input', 'rb-find-files-input'); searchInput.type = 'search';
		searchInput.placeholder = 'Text to find'; searchInput.setAttribute('aria-label', 'Text to find');
		const searchLabel = this.element('label', 'rb-find-files-field');
		const searchName = this.element('span', ''); searchName.textContent = 'Find';
		searchLabel.append(searchName, searchInput); form.append(searchLabel);
		let replacement: HTMLInputElement | undefined;
		if (replace) {
			replacement = this.element('input', 'rb-find-files-input'); replacement.type = 'text';
			replacement.placeholder = 'Replace with'; replacement.setAttribute('aria-label', 'Replace with');
			const label = this.element('label', 'rb-find-files-field');
			const name = this.element('span', ''); name.textContent = 'Replace';
			label.append(name, replacement); form.append(label);
		}
		const controls = this.element('div', 'rb-find-files-controls');
		const checkbox = (label: string) => {
			const wrapper = this.element('label', 'rb-find-files-check');
			const input = this.element('input', ''); input.type = 'checkbox'; input.setAttribute('aria-label', label);
			const name = this.element('span', ''); name.textContent = label;
			wrapper.append(input, name); controls.append(wrapper); return input;
		};
		const matchCase = checkbox('Match case');
		const wholeWords = checkbox('Words');
		const regex = checkbox('Regex');
		const maskEnabled = checkbox('File mask');
		const maskInput = this.element('input', 'rb-find-files-mask'); maskInput.type = 'text';
		maskInput.placeholder = '*.java,*.xml,!Test*.java'; maskInput.setAttribute('aria-label', 'File mask pattern');
		maskInput.disabled = true; controls.append(maskInput);
		const preview = this.element('div', 'rb-find-files-preview'); preview.setAttribute('role', 'listbox');
		preview.setAttribute('aria-label', 'Find in Files preview');
		const footer = this.element('div', 'rb-find-files-footer');
		const status = this.element('span', 'rb-find-files-status'); status.setAttribute('role', 'status');
		const openButton = this.element('button', 'rb-find-files-button'); openButton.type = 'button';
		openButton.textContent = 'Open in Find Window'; openButton.disabled = true;
		const cancelButton = this.element('button', 'rb-find-files-button'); cancelButton.type = 'button';
		cancelButton.textContent = 'Cancel'; footer.append(status, openButton, cancelButton);
		dialog.append(heading, form, controls, preview, footer); backdrop.append(dialog); this.root.append(backdrop);
		let generation = 0, timer: number | undefined, cancellation: CancellationTokenSource | undefined;
		let closed = false, busy = false, rows: FindPreviewRow[] = [], limitHit = false, message = '';
		const stopSearch = () => { cancellation?.cancel(); cancellation?.dispose(); cancellation = undefined; };
		const close = () => {
			if (closed) return;
			closed = true; ++generation;
			if (timer !== undefined) window.clearTimeout(timer);
			stopSearch(); backdrop.remove();
			if (this.closeDialog === close) this.closeDialog = undefined;
			previous?.focus?.();
		};
		this.closeDialog = close;
		const updateStatus = () => {
			status.textContent = message || (busy ? 'Searching…' : searchInput.value
				? `${rows.length}${limitHit ? '+' : ''} matching lines` : 'Type to find text.');
			openButton.disabled = !searchInput.value || busy || !!message;
		};
		const showRows = () => {
			preview.replaceChildren();
			for (const row of rows) {
				const button = this.element('button', 'rb-find-files-row'); button.type = 'button';
				button.setAttribute('role', 'option');
				const location = this.element('span', 'rb-find-files-location');
				location.textContent = `${row.resource.path.split('/').at(-1)}:${row.line}`;
				const text = this.element('span', 'rb-find-files-snippet'); text.textContent = row.text;
				button.append(location, text);
				button.addEventListener('click', () => {
					close();
					void this.commands.executeCommand('vscode.open', row.resource, { selection: {
						start: { line: row.line - 1, character: row.column - 1 },
						end: { line: row.line - 1, character: row.column - 1 }
					} }).catch(error => this.notifications.error(error));
				});
				preview.append(button);
			}
			updateStatus();
		};
		const schedule = () => {
			const ticket = ++generation;
			if (timer !== undefined) window.clearTimeout(timer);
			stopSearch(); rows = []; limitHit = false; busy = false; message = '';
			const pattern = searchInput.value;
			if (!pattern) { showRows(); return; }
			if (pattern.length > 500) { message = 'Search text is limited to 500 characters.'; showRows(); return; }
			let masks: ReturnType<typeof findFileMasks>;
			try { masks = findFileMasks(maskEnabled.checked ? maskInput.value : ''); }
			catch (error) { message = String(error instanceof Error ? error.message : error); showRows(); return; }
			busy = true; updateStatus();
			timer = window.setTimeout(() => {
				timer = undefined;
				const source = new CancellationTokenSource(); cancellation = source;
				const search: ITextQuery = { type: 2,
					folderQueries: folders.map(folder => findPreviewFolderQuery(folder.uri,
						this.configuration.getValue<ISearchConfiguration>({ resource: folder.uri }))),
					contentPattern: { pattern, isRegExp: regex.checked, isWordMatch: wholeWords.checked,
						isCaseSensitive: matchCase.checked }, maxResults: 101, onlyFileScheme: true,
					previewOptions: { matchLines: 1, charsPerLine: 260 },
					...(masks.include ? { includePattern: masks.include } : {}),
					...(masks.exclude ? { excludePattern: masks.exclude } : {}) };
				void this.searchService.textSearch(search, source.token).then(result => {
					if (closed || generation !== ticket || source.token.isCancellationRequested) return;
					const lines = new Map<string, FindPreviewRow>();
					for (const file of result.results) {
						if (file.resource.scheme !== 'file') continue;
						for (const found of file.results || []) {
							if (!('rangeLocations' in found)) continue;
							for (const location of found.rangeLocations) {
								const line = location.source.startLineNumber, column = location.source.startColumn;
								const key = `${file.resource.toString()}:${line}`;
								if (!lines.has(key)) lines.set(key, { resource: file.resource, line, column,
									text: found.previewText.replace(/\s+/g, ' ').slice(0, 260) });
								if (lines.size >= 100) break;
							}
							if (lines.size >= 100) break;
						}
						if (lines.size >= 100) break;
					}
					rows = [...lines.values()]; limitHit = !!result.limitHit || result.results.length > 100;
					busy = false; showRows();
				}, error => {
					if (closed || generation !== ticket || source.token.isCancellationRequested) return;
					busy = false; message = error instanceof Error ? error.message : String(error); showRows();
				}).finally(() => { if (cancellation === source) { cancellation = undefined; source.dispose(); } });
			}, 180);
		};
		const openFindWindow = () => {
			if (openButton.disabled || closed) return;
			const masks = findFileMasks(maskEnabled.checked ? maskInput.value : '');
			const options = { query: searchInput.value, ...(replace ? { replace: replacement!.value } : {}),
				isCaseSensitive: matchCase.checked, matchWholeWord: wholeWords.checked, isRegex: regex.checked,
				filesToInclude: masks.filesToInclude, filesToExclude: masks.filesToExclude,
				showIncludesExcludes: !!(masks.filesToInclude || masks.filesToExclude), triggerSearch: true };
			close();
			if (replace) {
				// findInFiles drops `replace` when search.mode uses a Search Editor.
				// The pinned Search View supports replacement in every configured search mode.
				void this.views.openView('workbench.view.search', false).then(view => {
					if (!view) throw new Error('Find Window could not be opened.');
					const searchView = view as unknown as {
						searchAndReplaceWidget: { toggleReplace(show: boolean): void; focus(): void };
						setSearchParameters(args: typeof options): void;
						toggleQueryDetails(moveFocus: boolean, show: boolean): void;
					};
					searchView.searchAndReplaceWidget.toggleReplace(true);
					searchView.setSearchParameters(options);
					searchView.toggleQueryDetails(false, options.showIncludesExcludes);
					searchView.searchAndReplaceWidget.focus();
				}).catch(error => this.notifications.error(error));
			} else {
				void this.commands.executeCommand('workbench.action.findInFiles', options)
					.catch(error => this.notifications.error(error));
			}
		};
		for (const input of [searchInput, matchCase, wholeWords, regex, maskEnabled, maskInput]) {
			input.addEventListener(input.type === 'checkbox' ? 'change' : 'input', () => {
				if (input === maskEnabled) maskInput.disabled = !maskEnabled.checked;
				schedule();
			});
		}
		openButton.addEventListener('click', openFindWindow);
		cancelButton.addEventListener('click', close); closeButton.addEventListener('click', close);
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
			else if (event.key === 'Enter' && document.activeElement === searchInput) {
				event.preventDefault(); event.stopPropagation(); openFindWindow();
			}
		});
		const editor = this.editors.activeTextEditorControl as ICodeEditor | undefined;
		const selection = editor?.getSelection?.(), model = editor?.getModel?.();
		if (selection && !selection.isEmpty() && model) {
			const selected = model.getValueInRange(selection);
			if (selected && selected.length <= 500 && !/[\r\n]/.test(selected)) searchInput.value = selected;
		}
		schedule(); searchInput.focus();
	}

	private openSearchEverywhereDialog(options: { tab?: SearchEverywhereTab } = {}): void {
		if (this.closeDialog || this.disposed) return;
		const document = this.root.ownerDocument;
		const window = document.defaultView!;
		const previous = document.activeElement as HTMLElement | null;
		const sessionId = `desktop:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 10)}`;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-search-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-search-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Search Everywhere');
		const heading = this.element('div', 'rb-search-heading');
		const title = this.element('strong', 'rb-search-title'); title.textContent = 'Search Everywhere';
		const closeButton = this.element('button', 'rb-clone-close'); closeButton.type = 'button';
		closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close Search Everywhere');
		heading.append(title, closeButton);
		const tabs = this.element('div', 'rb-search-tabs'); tabs.setAttribute('role', 'tablist');
		const searchBar = this.element('div', 'rb-search-bar');
		const input = this.element('input', 'rb-search-input'); input.type = 'search';
		input.placeholder = 'Search files, classes, symbols, actions and text';
		input.setAttribute('aria-label', 'Search Everywhere query');
		const includeExternal = this.element('label', 'rb-search-scope');
		const scopeInput = this.element('input', ''); scopeInput.type = 'checkbox';
		const scopeText = this.element('span', ''); scopeText.textContent = 'All Places';
		includeExternal.append(scopeInput, scopeText);
		const databaseScopeButton = this.element('button', 'rb-search-toolbar-button rb-search-database-scope');
		databaseScopeButton.type = 'button'; databaseScopeButton.hidden = true;
		databaseScopeButton.textContent = 'Current schema';
		databaseScopeButton.setAttribute('aria-label', 'Database search scope');
		const filterButton = this.element('button', 'rb-search-toolbar-button'); filterButton.type = 'button';
		filterButton.textContent = 'Filter'; filterButton.setAttribute('aria-label', 'Filter search results');
		const tabOptionsButton = this.element('button', 'rb-search-toolbar-button'); tabOptionsButton.type = 'button';
		tabOptionsButton.textContent = 'Tabs'; tabOptionsButton.setAttribute('aria-label', 'Choose search tabs');
		const findButton = this.element('button', 'rb-search-toolbar-button'); findButton.type = 'button';
		findButton.textContent = 'Open in Find'; findButton.setAttribute('aria-label', 'Open in Find Tool Window');
		searchBar.append(input, includeExternal, databaseScopeButton, filterButton, tabOptionsButton, findButton);
		const schemaPanel = this.element('div', 'rb-search-options rb-search-schema-panel'); schemaPanel.hidden = true;
		const filterPanel = this.element('div', 'rb-search-options'); filterPanel.hidden = true;
		const tabOptions = this.element('div', 'rb-search-options'); tabOptions.hidden = true;
		const results = this.element('div', 'rb-search-results'); results.setAttribute('role', 'listbox');
		results.setAttribute('aria-label', 'Search Everywhere results');
		const footer = this.element('div', 'rb-search-footer'); footer.setAttribute('role', 'status');
		dialog.append(heading, tabs, searchBar, schemaPanel, filterPanel, tabOptions, results, footer);
		backdrop.append(dialog); this.root.append(backdrop);
		const fileTypes = new Set(['java', 'kotlin', 'sql', 'other']);
		const symbolKinds = new Set(['class', 'method', 'field', 'other']);
		const databaseKindChoices: [string, string][] = [
			['schema', 'Schemas and databases'], ['table', 'Tables'], ['view', 'Views'],
			['procedure', 'Procedures'], ['function', 'Functions'], ['trigger', 'Triggers'],
			['event', 'Events'], ['sequence', 'Sequences'], ['package', 'Packages'],
			['package-body', 'Package bodies'], ['column', 'Columns'], ['index', 'Indexes'],
			['constraint', 'Constraints']
		];
		const databaseKinds = new Set(databaseKindChoices.map(([kind]) => kind));
		const textOptions = { matchCase: false, wholeWords: false, regex: false };
		let showText = true, showGit = false;
		try {
			const stored = JSON.parse(this.layoutStorage?.getItem('rocketbrain.workbench.searchEverywhere.tabs') || '{}');
			if (typeof stored.text === 'boolean') showText = stored.text;
			if (typeof stored.git === 'boolean') showGit = stored.git;
		} catch { /* A corrupt layout preference does not prevent search. */ }
		if (options.tab === 'text') showText = true;
		if (options.tab === 'git') showGit = true;
		const databaseMode = this.currentMode() === 'database';
		let currentTab: SearchEverywhereTab = options.tab || 'all';
		let nonProjectScope = false;
		let query = '', rows: SearchEverywhereRow[] = [], selectedIndex = 0, databaseScope = '';
		let selectedSchemas: string[] | undefined, selectedScopeRevision: number | undefined, schemaRequest = 0;
		let revision = 0, recent = false, busy = false, closed = false, opening = false;
		let timer: number | undefined, lastShift = 0, message = '';
		const availableTabs = (): { id: SearchEverywhereTab; label: string }[] => [
			{ id: 'all', label: 'All' }, { id: 'classes', label: 'Classes' },
			{ id: 'files', label: 'Files' }, { id: 'symbols', label: 'Symbols' },
			{ id: 'actions', label: 'Actions' },
			...(showText ? [{ id: 'text' as const, label: 'Text' }] : []),
			...(showGit ? [{ id: 'git' as const, label: 'Git' }] : []),
			...(databaseMode ? [{ id: 'database' as const, label: 'Database' }] : [])
		];
		const persistTabs = () => {
			try { this.layoutStorage?.setItem('rocketbrain.workbench.searchEverywhere.tabs', JSON.stringify({ text: showText, git: showGit })); }
			catch { /* Search remains usable without profile persistence. */ }
		};
		const closeSelf = () => finish(true);
		const finish = (restoreFocus: boolean) => {
			if (closed) return;
			closed = true; ++revision; ++schemaRequest;
			if (timer !== undefined) window.clearTimeout(timer);
			if (this.closeDialog === closeSelf) this.closeDialog = undefined;
			backdrop.remove();
			void this.commands.executeCommand('rocketbrain.searchEverywhere.closeSession', sessionId).catch(() => {});
			if (restoreFocus) previous?.focus?.();
		};
		this.closeDialog = closeSelf;
		const updateDatabaseScopeLabel = () => {
			const label = selectedSchemas?.length
				? `Schemas: ${selectedSchemas.join(', ')} (this connection)`
				: `Current schema${databaseScope ? `: ${databaseScope}` : ''} (this connection)`;
			databaseScopeButton.textContent = label;
			databaseScopeButton.title = label;
		};
		const updateFooter = () => {
			const databaseLabel = selectedSchemas?.length
				? `MySQL/MariaDB schemas ${selectedSchemas.join(', ')} on this connection`
				: databaseScope ? `current MySQL/MariaDB schema ${databaseScope}` : 'current MySQL/MariaDB schema';
			footer.textContent = message || (busy ? 'Searching…' : currentTab === 'database'
				? rows.length ? `${rows.length} database objects shown (up to 120) · ${databaseLabel}`
					: query.trim() ? `No matching objects in ${databaseLabel}, or no live connection.`
						: `Type a name or /tables to search ${databaseLabel}.` : recent
				? rows.length ? `${rows.length} recent files` : 'No recent files in this project.'
				: rows.length ? `${rows.length} results` : query.trim() ? 'No results. The project index may still be loading.' : 'Type to search.');
			findButton.disabled = currentTab === 'actions' || currentTab === 'database' || !query.trim() || busy ||
				currentTab === 'text' && fileTypes.size === 0;
		};
		const renderRows = () => {
			results.replaceChildren();
			for (const [index, item] of rows.entries()) {
				const row = this.element('button', 'rb-search-result'); row.type = 'button';
				row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === selectedIndex));
				row.classList.toggle('rb-search-result-selected', index === selectedIndex);
				const kind = this.element('span', 'rb-search-result-kind'); kind.textContent = item.type;
				const main = this.element('span', 'rb-search-result-main');
				const name = this.element('strong', 'rb-search-result-name'); name.textContent = item.label;
				const detail = this.element('span', 'rb-search-result-detail'); detail.textContent = item.description;
				main.append(name, detail);
				if (item.preview) { const preview = this.element('small', 'rb-search-result-preview'); preview.textContent = item.preview; main.append(preview); }
				row.append(kind, main);
				row.addEventListener('click', () => { selectedIndex = index; void openSelected(); });
				results.append(row);
			}
			updateFooter();
		};
		const selectIndex = (index: number) => {
			if (!rows.length) return;
			selectedIndex = Math.max(0, Math.min(rows.length - 1, index));
			for (const [position, row] of Array.from(results.children).entries()) {
				row.setAttribute('aria-selected', String(position === selectedIndex));
				row.classList.toggle('rb-search-result-selected', position === selectedIndex);
			}
			(results.children[selectedIndex] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' });
		};
		const run = async (requestedRevision: number) => {
			try {
				await this.extensions.activateByEvent('onCommand:rocketbrain.searchEverywhere');
				if (closed || requestedRevision !== revision) return;
				const response = await this.commands.executeCommand<SearchEverywhereResponse>('rocketbrain.searchEverywhere.collect', {
					sessionId, revision: requestedRevision, query, tab: currentTab,
					scope: nonProjectScope && currentTab !== 'database' ? 'all' : 'project',
					fileTypes: [...fileTypes], symbolKinds: [...symbolKinds], textOptions: { ...textOptions },
					...(currentTab === 'database' && { databaseKinds: [...databaseKinds],
						...(selectedSchemas && { databaseSchemas: [...selectedSchemas], databaseScopeRevision: selectedScopeRevision }) })
				});
				if (closed || requestedRevision !== revision || response?.stale) return;
				rows = Array.isArray(response?.items) ? response.items : [];
				databaseScope = typeof response?.databaseScope === 'string' ? response.databaseScope : '';
				updateDatabaseScopeLabel();
				recent = Boolean(response?.recent); selectedIndex = 0; message = '';
			} catch (error) {
				if (closed || requestedRevision !== revision) return;
				if (currentTab === 'database' && selectedSchemas) {
					selectedSchemas = undefined; selectedScopeRevision = undefined; updateDatabaseScopeLabel();
				}
				rows = []; recent = false; message = `Search failed: ${String(error)}`;
			} finally {
				if (!closed && requestedRevision === revision) { busy = false; renderRows(); }
			}
		};
		const schedule = (immediate = false) => {
			if (closed) return;
			const requestedRevision = ++revision;
			if (timer !== undefined) window.clearTimeout(timer);
			rows = []; selectedIndex = 0; recent = false; busy = true; message = '';
			renderRows();
			if (immediate) void run(requestedRevision);
			else timer = window.setTimeout(() => { timer = undefined; void run(requestedRevision); },
				currentTab === 'text' || currentTab === 'database' ? 260 : 120);
		};
		const renderTabs = () => {
			if (!availableTabs().some(tab => tab.id === currentTab)) currentTab = 'all';
			const databaseTab = currentTab === 'database';
			includeExternal.hidden = databaseTab;
			databaseScopeButton.hidden = !databaseTab;
			scopeInput.checked = databaseTab ? false : nonProjectScope;
			scopeText.textContent = 'All Places';
			if (!databaseTab) schemaPanel.hidden = true;
			updateDatabaseScopeLabel();
			input.placeholder = databaseTab ? 'Search objects by name or enter /tables' : 'Search files, classes, symbols, actions and text';
			tabs.replaceChildren();
			for (const tab of availableTabs()) {
				const button = this.element('button', 'rb-search-tab'); button.type = 'button';
				button.textContent = tab.label; button.setAttribute('role', 'tab');
				button.setAttribute('aria-selected', String(currentTab === tab.id));
				button.classList.toggle('rb-search-tab-selected', currentTab === tab.id);
				button.addEventListener('click', () => {
					currentTab = tab.id; schemaPanel.hidden = true; ++schemaRequest;
					renderTabs(); renderFilter(); schedule(true); input.focus();
				});
				tabs.append(button);
			}
			updateFooter();
		};
		const renderFilter = () => {
			filterPanel.replaceChildren();
			const groups: { title: string; choices: [string, string][]; selection: Set<string> }[] = [];
			if (['all', 'files', 'text'].includes(currentTab)) groups.push({ title: 'File types', selection: fileTypes,
				choices: [['java', 'Java'], ['kotlin', 'Kotlin'], ['sql', 'SQL'], ['other', 'Other']] });
			if (['all', 'classes', 'symbols'].includes(currentTab)) groups.push({ title: 'Symbol types', selection: symbolKinds,
				choices: [['class', 'Classes'], ['method', 'Methods'], ['field', 'Fields'], ['other', 'Other']] });
			if (currentTab === 'database') groups.push({ title: 'Database object types',
				selection: databaseKinds, choices: databaseKindChoices });
			const textTab = currentTab === 'text';
			filterButton.disabled = groups.length === 0 && !textTab;
			if (!groups.length && !textTab) filterPanel.hidden = true;
			for (const group of groups) {
				const title = this.element('strong', 'rb-search-option-heading'); title.textContent = group.title; filterPanel.append(title);
				for (const [id, label] of group.choices) {
					const option = this.element('label', 'rb-search-option');
					const check = this.element('input', ''); check.type = 'checkbox'; check.checked = group.selection.has(id);
					check.addEventListener('change', () => { if (check.checked) group.selection.add(id); else group.selection.delete(id); schedule(true); });
					const name = this.element('span', ''); name.textContent = label; option.append(check, name); filterPanel.append(option);
				}
			}
			if (textTab) {
				const heading = this.element('strong', 'rb-search-option-heading'); heading.textContent = 'Text options';
				filterPanel.append(heading);
				for (const [key, label] of [
					['matchCase', 'Match case'], ['wholeWords', 'Whole words'], ['regex', 'Regular expression']
				] as const) {
					const option = this.element('label', 'rb-search-option');
					const check = this.element('input', ''); check.type = 'checkbox'; check.checked = textOptions[key];
					check.setAttribute('aria-label', label);
					check.addEventListener('change', () => { textOptions[key] = check.checked; schedule(true); });
					const name = this.element('span', ''); name.textContent = label; option.append(check, name);
					filterPanel.append(option);
				}
			}
		};
		const renderTabOptions = () => {
			tabOptions.replaceChildren();
			for (const [id, label, shown] of [['text', 'Text', showText], ['git', 'Git', showGit]] as const) {
				const option = this.element('label', 'rb-search-option');
				const check = this.element('input', ''); check.type = 'checkbox'; check.checked = shown;
				check.addEventListener('change', () => {
					if (id === 'text') showText = check.checked; else showGit = check.checked;
					persistTabs(); renderTabs(); renderFilter(); schedule(true);
				});
				const text = this.element('span', ''); text.textContent = `${label} tab`;
				option.append(check, text); tabOptions.append(option);
			}
		};
		const selectTab = (offset: number) => {
			const choices = availableTabs();
			const index = choices.findIndex(tab => tab.id === currentTab);
			currentTab = choices[(index + offset + choices.length) % choices.length].id;
			schemaPanel.hidden = true; ++schemaRequest;
			renderTabs(); renderFilter(); schedule(true);
		};
		const openDatabaseSchemaScope = async () => {
			if (closed || currentTab !== 'database') return;
			if (!schemaPanel.hidden) { schemaPanel.hidden = true; ++schemaRequest; input.focus(); return; }
			filterPanel.hidden = true; tabOptions.hidden = true; schemaPanel.hidden = false;
			schemaPanel.textContent = 'Loading accessible schemas on this connection…';
			const request = ++schemaRequest;
			try {
				await this.extensions.activateByEvent('onCommand:rocketbrain.searchEverywhere');
				if (closed || schemaPanel.hidden || request !== schemaRequest || currentTab !== 'database') return;
				const catalog = await this.commands.executeCommand<DatabaseSearchSchemaScope>('rocketbrain.searchEverywhere.databaseSchemas');
				if (closed || schemaPanel.hidden || request !== schemaRequest || currentTab !== 'database') return;
				if (!catalog || !Number.isSafeInteger(catalog.revision) || !catalog.current ||
					!Array.isArray(catalog.schemas) || !catalog.schemas.length || catalog.schemas.length > 501) {
					throw new Error('The active connection has no available schema list.');
				}
				if (selectedSchemas && (selectedScopeRevision !== catalog.revision ||
					selectedSchemas.some(schema => !catalog.schemas.includes(schema)))) {
					selectedSchemas = undefined; selectedScopeRevision = undefined; schedule(true);
				}
				databaseScope = catalog.current; updateDatabaseScopeLabel(); updateFooter();
				const available = [...new Set(catalog.schemas.filter(schema => typeof schema === 'string' && schema.length <= 64))];
				const checked = new Set(selectedSchemas || [catalog.current]);
				schemaPanel.replaceChildren();
				const title = this.element('strong', 'rb-search-option-heading');
				title.textContent = 'Schemas on this MySQL/MariaDB connection'; schemaPanel.append(title);
				const currentOnly = this.element('button', 'rb-search-toolbar-button'); currentOnly.type = 'button';
				currentOnly.textContent = `Current schema only: ${catalog.current}`;
				currentOnly.addEventListener('click', () => {
					selectedSchemas = undefined; selectedScopeRevision = undefined; schemaPanel.hidden = true;
					updateDatabaseScopeLabel(); schedule(true); input.focus();
				});
				schemaPanel.append(currentOnly);
				const list = this.element('div', 'rb-search-schema-list');
				const apply = this.element('button', 'rb-search-toolbar-button'); apply.type = 'button'; apply.textContent = 'Apply schemas';
				const count = this.element('span', 'rb-search-schema-count');
				const updateCount = () => {
					count.textContent = `${checked.size} selected · 1–8 schemas on this connection`;
					apply.disabled = checked.size < 1 || checked.size > 8;
				};
				for (const schema of available) {
					const option = this.element('label', 'rb-search-option');
					const check = this.element('input', ''); check.type = 'checkbox'; check.checked = checked.has(schema);
					check.addEventListener('change', () => { if (check.checked) checked.add(schema); else checked.delete(schema); updateCount(); });
					const name = this.element('span', ''); name.textContent = schema; option.append(check, name); list.append(option);
				}
				schemaPanel.append(list, count, apply);
				if (catalog.limited) {
					const note = this.element('span', 'rb-search-schema-count');
					note.textContent = 'Showing the first 500 accessible schemas and the current schema.'; schemaPanel.append(note);
				}
				updateCount();
				apply.addEventListener('click', () => {
					if (apply.disabled || closed || currentTab !== 'database') return;
					selectedSchemas = [...checked]; selectedScopeRevision = catalog.revision;
					schemaPanel.hidden = true; updateDatabaseScopeLabel(); schedule(true); input.focus();
				});
			} catch (error) {
				if (!closed && !schemaPanel.hidden && request === schemaRequest) {
					schemaPanel.textContent = `Could not list schemas: ${String(error)}`;
				}
			}
		};
		const openSelected = async () => {
			const item = rows[selectedIndex];
			if (!item || opening || closed) return;
			opening = true; backdrop.hidden = true;
			if (this.closeDialog === closeSelf) this.closeDialog = undefined;
			try {
				await this.commands.executeCommand('rocketbrain.searchEverywhere.openResult', { sessionId, id: item.id });
				finish(false);
			} catch (error) {
				if (closed) return;
				backdrop.hidden = false; this.closeDialog = closeSelf;
				message = `Could not open result: ${String(error)}`; updateFooter(); input.focus();
			} finally { opening = false; }
		};
		input.addEventListener('input', () => { query = input.value; schedule(); });
		databaseScopeButton.addEventListener('click', () => { void openDatabaseSchemaScope(); });
		scopeInput.addEventListener('change', () => {
			if (currentTab === 'database') return;
			nonProjectScope = scopeInput.checked; schedule(true);
		});
		filterButton.addEventListener('click', () => { filterPanel.hidden = !filterPanel.hidden; tabOptions.hidden = true; schemaPanel.hidden = true; ++schemaRequest; });
		tabOptionsButton.addEventListener('click', () => { tabOptions.hidden = !tabOptions.hidden; filterPanel.hidden = true; schemaPanel.hidden = true; ++schemaRequest; });
		findButton.addEventListener('click', () => {
			if (findButton.disabled) return;
			const term = query.trim(); finish(false);
			// The popup scans only these text file extensions. Pass the same type
			// selection to Find in Files instead of silently searching every file.
			const textExtensions: Record<string, string[]> = {
				java: ['java'], kotlin: ['kt', 'kts'], sql: ['sql'],
				other: ['xml', 'json', 'yaml', 'yml', 'properties', 'gradle', 'md', 'txt',
					'js', 'jsx', 'ts', 'tsx', 'html', 'css', 'scss', 'py', 'sh']
			};
			const selectedExtensions = Object.entries(textExtensions)
				.filter(([family]) => fileTypes.has(family)).flatMap(([, extensions]) => extensions);
			const options = currentTab === 'text'
				? { query: term, isCaseSensitive: textOptions.matchCase,
					matchWholeWord: textOptions.wholeWords, isRegex: textOptions.regex,
					filesToInclude: `**/*.{${selectedExtensions.join(',')}}`,
					filesToExclude: '**/{node_modules,.git}/**', showIncludesExcludes: true,
					triggerSearch: true }
				: { query: term };
			void this.commands.executeCommand('workbench.action.findInFiles', options);
		});
		closeButton.addEventListener('click', closeSelf);
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') {
				event.preventDefault(); event.stopPropagation();
				if (!schemaPanel.hidden) { schemaPanel.hidden = true; ++schemaRequest; input.focus(); }
				else closeSelf();
				return;
			}
			if (event.key === 'Shift' && !event.ctrlKey && !event.altKey) {
				const now = Date.now();
				if (now - lastShift < 550 && currentTab !== 'database') {
					event.preventDefault(); event.stopPropagation();
					nonProjectScope = !nonProjectScope; scopeInput.checked = nonProjectScope; schedule(true);
				}
				lastShift = now; return;
			}
			if (event.altKey && event.key.toLowerCase() === 'n') {
				event.preventDefault(); event.stopPropagation();
				if (currentTab !== 'database') {
					nonProjectScope = !nonProjectScope; scopeInput.checked = nonProjectScope; schedule(true);
				}
				return;
			}
			if (event.ctrlKey && event.key.toLowerCase() === 'n') {
				event.preventDefault(); event.stopPropagation(); currentTab = event.altKey ? 'symbols' : event.shiftKey ? 'files' : 'classes';
				renderTabs(); renderFilter(); schedule(true); return;
			}
			if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'a') {
				event.preventDefault(); event.stopPropagation(); currentTab = 'actions'; renderTabs(); renderFilter(); schedule(true); return;
			}
			if (event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); selectTab(event.shiftKey ? -1 : 1); return; }
			if (event.ctrlKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
				event.preventDefault(); event.stopPropagation(); selectIndex(event.key === 'ArrowDown' ? rows.length - 1 : 0); return;
			}
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault(); event.stopPropagation(); selectIndex(selectedIndex + (event.key === 'ArrowDown' ? 1 : -1)); return;
			}
			if (event.key === 'Enter' && document.activeElement === input) {
				event.preventDefault(); event.stopPropagation(); void openSelected();
			}
		});
		renderTabs(); renderFilter(); renderTabOptions(); schedule(true); input.focus();
	}

	private openVcsOperationsPopup(): void {
		const mode = this.currentMode();
		const hasProjectFolder = Number(this.context.getContextKeyValue('workspaceFolderCount')) > 0;
		const virtualDefault = mode === 'database' && this.firstRunComplete && !hasProjectFolder;
		if (this.closeDialog || this.disposed || (!hasProjectFolder && !virtualDefault)) return;
		const trusted = this.context.getContextKeyValue('isWorkspaceTrusted') === true;
		const hasRepository = hasProjectFolder && Number(this.context.getContextKeyValue('gitOpenRepositoryCount')) > 0;
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-vcs-operations-backdrop');
		const popup = this.element('div', 'rb-vcs-operations-popup');
		popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-modal', 'true');
		popup.setAttribute('aria-label', 'VCS Operations');
		const title = this.element('h2', 'rb-vcs-operations-title'); title.textContent = 'VCS Operations';
		const search = this.element('input', 'rb-vcs-operations-search'); search.type = 'search';
		search.placeholder = 'Search VCS actions'; search.setAttribute('aria-label', 'Search VCS actions');
		const list = this.element('div', 'rb-vcs-operations-list'); list.setAttribute('role', 'menu');
		list.setAttribute('aria-label', 'VCS actions');
		const status = this.element('p', 'rb-vcs-operations-status');
		status.textContent = virtualDefault ?
			'The default project has no project folder. Create or open a project before enabling version control.' :
			trusted ? hasRepository ? '' : 'Open or initialize a Git repository to use Git actions.' :
				'Trust the project to change version control settings.';
		popup.append(title, search, list, status); backdrop.append(popup); this.root.append(backdrop);
		type VcsAction = { label: string; command: string; args?: unknown[]; enabled: boolean };
		const projectActions: VcsAction[] = [
			{ label: 'Enable Version Control Integration…', command: 'rocketbrain.desktop.enableVersionControlIntegration', enabled: trusted },
			{ label: 'Directory Mappings…', command: 'rocketbrain.desktop.settingsDialog',
				args: [{ page: 'version-control' }], enabled: true },
			{ label: 'Commit…', command: mode === 'java' ? 'rocketbrain.vcs.commit.show' : 'git.commit',
				enabled: trusted && hasRepository },
			{ label: 'Update Project…', command: 'git.pull', enabled: trusted && hasRepository },
			{ label: 'Push…', command: 'rocketbrain.editor.pushChanges', enabled: trusted && hasRepository },
			{ label: 'New Tag…', command: 'rocketbrain.vcs.tag.new', enabled: trusted && hasRepository },
			{ label: 'Open Source Control', command: 'workbench.view.scm', enabled: trusted && hasRepository },
			...(mode === 'java' ? [
				{ label: 'Open Git Tool Window', command: 'rocketbrain.vcs.log.show', enabled: trusted && hasRepository },
				{ label: 'Open Commit Tool Window', command: 'rocketbrain.vcs.commit.show', enabled: trusted && hasRepository }
			] : [])
		];
		const actions: VcsAction[] = virtualDefault ? [
			{ label: 'New Project…', command: 'rocketbrain.db.project.new', enabled: true },
			{ label: 'Open Project…', command: 'rocketbrain.db.project.open', enabled: true },
			{ label: 'Enable Version Control Integration…', command: 'rocketbrain.desktop.enableVersionControlIntegration', enabled: false }
		] : projectActions;
		let visible: HTMLButtonElement[] = [];
		const finish = () => {
			if (this.closeDialog !== finish) return;
			this.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
		};
		this.closeDialog = finish;
		const activate = (action: VcsAction) => {
			if (!action.enabled || this.disposed) return;
			if (this.currentMode() !== mode) { finish(); return; }
			if (!virtualDefault && Number(this.context.getContextKeyValue('workspaceFolderCount')) < 1) {
				finish(); return;
			}
			finish();
			void this.commands.executeCommand(action.command, ...(action.args || []))
				.catch(error => this.notifications.error(error));
		};
		const render = () => {
			list.replaceChildren(); visible = [];
			const query = search.value.trim().toLocaleLowerCase();
			for (const action of actions.filter(item => item.label.toLocaleLowerCase().includes(query))) {
				const item = this.element('button', 'rb-vcs-operations-item'); item.type = 'button';
				item.setAttribute('role', 'menuitem'); item.textContent = action.label;
				item.disabled = !action.enabled;
				item.addEventListener('click', () => activate(action));
				list.append(item); if (action.enabled) visible.push(item);
			}
			if (!list.children.length) {
				const empty = this.element('p', 'rb-vcs-operations-empty'); empty.textContent = 'No matching VCS actions.';
				list.append(empty);
			}
		};
		search.addEventListener('input', render);
		backdrop.addEventListener('pointerdown', event => { if (event.target === backdrop) finish(); });
		popup.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(); return; }
			if (event.key === 'Tab') {
				const last = visible.at(-1) || search;
				if (event.shiftKey && document.activeElement === search) {
					event.preventDefault(); last.focus();
				} else if (!event.shiftKey && document.activeElement === last) {
					event.preventDefault(); search.focus();
				}
				return;
			}
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				const index = visible.indexOf(document.activeElement as HTMLButtonElement);
				visible[(index + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length]?.focus();
			} else if (event.key === 'Enter' && document.activeElement === search) {
				event.preventDefault(); visible[0]?.click();
			}
		});
		render(); search.focus();
	}

	private async openEnableVersionControlIntegration(): Promise<void> {
		const mode = this.currentMode();
		if (this.closeDialog || this.disposed) return;
		let snapshot: { status?: string; projectRoot?: string | null; gitAvailable?: boolean;
			mappings?: { directory?: string; path?: string; vcs: string }[]; ignoredRoots?: string[] };
		try {
			snapshot = await this.commands.executeCommand<typeof snapshot>(mode === 'java' ?
				'rocketbrain.idea.vcs.directoryMappings' : 'rocketbrain.db.project.directoryMappings');
			if (snapshot?.status !== 'listed') throw new Error('Version control mappings could not be loaded.');
		} catch (error) { this.notifications.error(error); return; }
		if (this.currentMode() !== mode || this.closeDialog || this.disposed) return;
		const roots = mode === 'java' ? [snapshot.projectRoot].filter((value): value is string => Boolean(value)) :
			(snapshot.mappings || []).map(row => row.path).filter((value): value is string => Boolean(value));
		if (!roots.length) { this.notifications.error('Open a local project to enable version control integration.'); return; }
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-settings-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Enable Version Control Integration');
		const heading = this.element('h2', 'rb-clone-title'); heading.textContent = 'Enable Version Control Integration';
		const label = this.element('label', 'rb-settings-field');
		const caption = this.element('span', 'rb-settings-field-name'); caption.textContent = 'Version control system';
		const select = this.element('select', 'rb-clone-select'); select.setAttribute('aria-label', 'Version control system');
		const git = this.element('option', ''); git.value = 'Git'; git.textContent = 'Git'; select.append(git);
		const note = this.element('small', 'rb-settings-field-description');
		note.textContent = snapshot.gitAvailable ? 'Other version control systems are not supported yet.' :
			'The bundled Git extension is unavailable.';
		label.append(caption, select, note);
		const rootSelect = this.element('select', 'rb-clone-select');
		let rootLabel: HTMLElement | undefined;
		if (roots.length > 1) {
			rootLabel = this.element('label', 'rb-settings-field');
			const rootCaption = this.element('span', 'rb-settings-field-name'); rootCaption.textContent = 'Project directory';
			rootSelect.setAttribute('aria-label', 'Project directory');
			for (const root of roots) {
				const option = this.element('option', ''); option.value = root; option.textContent = root; rootSelect.append(option);
			}
			rootLabel.append(rootCaption, rootSelect);
		}
		const footer = this.element('div', 'rb-clone-footer');
		const status = this.element('span', 'rb-settings-status'); status.setAttribute('role', 'status');
		const actions = this.element('div', 'rb-clone-actions');
		const cancel = this.element('button', 'rb-clone-button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
		const ok = this.element('button', 'rb-clone-button rb-clone-primary'); ok.type = 'button'; ok.textContent = 'OK';
		ok.disabled = !snapshot.gitAvailable;
		actions.append(cancel, ok); footer.append(status, actions);
		dialog.append(heading, label, ...(rootLabel ? [rootLabel] : []), footer);
		backdrop.append(dialog); this.root.append(backdrop);
		let closed = false, pending = false;
		const finish = () => {
			if (closed || pending) return;
			closed = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
		};
		this.closeDialog = finish;
		cancel.addEventListener('click', finish);
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); finish(); }
		});
		ok.addEventListener('click', async () => {
			if (closed || pending || !snapshot.gitAvailable) return;
			pending = true; ok.disabled = true; cancel.disabled = true;
			try {
				if (this.currentMode() !== mode) throw new Error('The project mode changed. Open the dialog again.');
				const result = await this.commands.executeCommand<{ status?: string; initialized?: boolean }>(mode === 'java' ?
					'rocketbrain.idea.vcs.enableVersionControlIntegration' :
					'rocketbrain.db.project.enableVersionControlIntegration', ...(mode === 'java' ? [] : [{ path: rootSelect.value || roots[0] }]));
				if (result?.status !== 'enabled') throw new Error('Git integration was not enabled.');
				pending = false; finish();
				this.notifications.info(result.initialized ? 'Git repository initialized and mapped for this project.' :
					'Git integration enabled for the project root.');
			} catch (error) {
				pending = false; status.textContent = error instanceof Error ? error.message : String(error);
				ok.disabled = false; cancel.disabled = false;
			}
		});
		select.focus();
	}

	private openProjectAnalysisDialog(): void {
		const mode = this.currentMode();
		if (this.closeDialog || this.disposed || !['java', 'database'].includes(mode)) return;
		const document = this.root.ownerDocument;
		const win = document.defaultView;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-processes-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-processes-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Processes');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title'); title.textContent = 'Processes';
		const closeButton = this.element('button', 'rb-clone-close'); closeButton.type = 'button';
		closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close');
		header.append(title, closeButton);
		const body = this.element('div', 'rb-processes-body');
		const task = this.element('div', 'rb-processes-task'); task.setAttribute('role', 'status');
		const progress = this.element('div', 'rb-processes-progress');
		progress.setAttribute('role', 'progressbar');
		const detail = this.element('p', 'rb-processes-detail');
		const pause = this.element('button', 'rb-clone-button rb-processes-pause');
		pause.type = 'button'; pause.textContent = 'Pause'; pause.disabled = true;
		pause.title = mode === 'java' ? 'Pausing JDT project analysis is not available.' :
			'Pause DataGrip SQL source analysis after the current file.';
		body.append(task, progress, detail, pause);
		const footer = this.element('div', 'rb-clone-footer');
		const actions = this.element('div', 'rb-clone-actions');
		const close = this.element('button', 'rb-clone-button'); close.type = 'button'; close.textContent = 'Close';
		actions.append(close); footer.append(actions);
		dialog.append(header, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		let closed = false, timer: number | undefined;
		const finish = () => {
			if (closed) return;
			closed = true;
			if (timer !== undefined) win?.clearTimeout(timer);
			this.closeDialog = undefined;
			backdrop.remove(); previous?.focus?.();
		};
		this.closeDialog = finish;
		close.addEventListener('click', finish);
		closeButton.addEventListener('click', finish);
		const labels: Record<string, string> = {
			starting: mode === 'java' ? 'Starting Java project analysis' : 'Starting DataGrip project analysis',
			scanning: 'Scanning files',
			analyzing: 'Analyzing project to enable smart features',
			paused: 'Analyzing project paused',
			ready: 'No background processes', idle: 'No background processes',
			error: 'Project analysis needs attention',
			limited: 'Project analysis incomplete'
		};
		let actionPending = false;
		pause.addEventListener('click', () => {
			if (mode !== 'database' || actionPending || closed || pause.disabled) return;
			const command = pause.textContent === 'Resume' ? 'rocketbrain.db.projectAnalysis.resume' :
				'rocketbrain.db.projectAnalysis.pause';
			actionPending = true; pause.disabled = true;
			void this.commands.executeCommand(command).then(() => { if (!closed) void refresh(); })
				.catch(() => { if (!closed) detail.textContent = 'Project analysis could not change state. Retry from Processes.'; })
				.finally(() => { actionPending = false; });
		});
		const refresh = async (): Promise<void> => {
			if (closed) return;
			if (timer !== undefined) { win?.clearTimeout(timer); timer = undefined; }
			try {
				if (this.currentMode() !== mode) { finish(); return; }
				const result = await this.commands.executeCommand<{
					phase?: string; percent?: number | null; active?: boolean;
					canPause?: boolean; canResume?: boolean; files?: number; analyzedFiles?: number
				}>(mode === 'java' ? 'rocketbrain.java.projectAnalysis.snapshot' :
					'rocketbrain.db.projectAnalysis.snapshot');
				if (closed) return;
				const phase = result?.phase && Object.hasOwn(labels, result.phase) ? result.phase : 'idle';
				const percent = Number.isInteger(result?.percent) && result!.percent! >= 0 &&
					result!.percent! <= 100 ? result!.percent : null;
				task.textContent = labels[phase] + (percent === null ? '' : ` · ${percent}%`);
				progress.setAttribute('aria-label', labels[phase]);
				if (percent === null) progress.removeAttribute('aria-valuenow');
				else progress.setAttribute('aria-valuenow', String(percent));
				progress.hidden = result?.active !== true;
				pause.hidden = phase !== 'analyzing' && phase !== 'paused';
				pause.textContent = phase === 'paused' ? 'Resume' : 'Pause';
				pause.disabled = actionPending || mode === 'java' ||
					(phase === 'paused' ? result?.canResume !== true : result?.canPause !== true);
				detail.textContent = mode === 'java' ? result?.active === true
					? 'Java navigation and code assistance may be limited until analysis finishes.'
					: phase === 'error' ? 'Check Java Setup and the Java output before retrying.' : '' :
					phase === 'limited' ? 'Some SQL files were not analyzed within the project source limits.' :
					phase === 'error' ? 'Trust the project and inspect the local SQL source files before retrying.' :
					result?.active === true ? 'SQL source analysis is processing project files. Editing remains available.' : '';
			} catch {
				if (!closed) { task.textContent = 'Project analysis status is unavailable.';
					progress.hidden = true; pause.hidden = true; detail.textContent = ''; }
			}
			if (!closed) timer = win?.setTimeout(() => { void refresh(); }, 700);
		};
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(); }
			else if (event.key === 'Tab') {
				if (event.shiftKey && document.activeElement === closeButton) {
					event.preventDefault(); close.focus();
				} else if (!event.shiftKey && document.activeElement === close) {
					event.preventDefault(); closeButton.focus();
				}
			}
		});
		void refresh();
		win?.requestAnimationFrame(() => close.focus());
	}

	private openInvalidateCachesDialog(): void {
		const mode = this.currentMode();
		if (this.closeDialog || this.disposed || !['java', 'database'].includes(mode)) return;
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-cache-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-cache-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Invalidate Caches');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title'); title.textContent = 'Invalidate Caches';
		const closeButton = this.element('button', 'rb-clone-close'); closeButton.type = 'button';
		closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close');
		header.append(title, closeButton);
		const body = this.element('div', 'rb-cache-body');
		const description = this.element('p', 'rb-cache-description');
		description.textContent = mode === 'java'
			? 'Invalidate and Restart clears only this project’s main Rocketbrain Java index after restart. Other projects, source-only indexes, Local History, VCS Log, browser data, and installed Java engines are not changed.'
			: 'Invalidate and Restart reloads the workbench and rebuilds this DataGrip project’s local SQL source analysis. Database connections, saved project files, and Local History are not cleared.';
		body.append(description);
		for (const labelText of ['Clear file system cache and Local History',
			'Clear VCS Log caches and indexes', 'Delete embedded browser engine cache and cookies']) {
			const label = this.element('label', 'rb-cache-choice');
			const input = this.element('input', ''); input.type = 'checkbox'; input.disabled = true;
			input.title = mode === 'java' ? 'This optional cache is outside the reviewed Rocketbrain Java index scope.' :
				'This optional cache is outside the reviewed DataGrip SQL source analysis scope.';
			const text = this.element('span', ''); text.textContent = labelText;
			label.append(input, text); body.append(label);
		}
		const footer = this.element('div', 'rb-clone-footer');
		const status = this.element('span', 'rb-cache-status'); status.setAttribute('role', 'status');
		const actions = this.element('div', 'rb-clone-actions');
		const button = (label: string) => { const result = this.element('button', 'rb-clone-button');
			result.type = 'button'; result.textContent = label; return result; };
		const cancel = button('Cancel');
		const restart = button('Just Restart');
		const invalidate = button('Invalidate and Restart');
		invalidate.classList.add('rb-clone-primary');
		invalidate.title = mode === 'java' ? 'Clear this project’s main Rocketbrain Java index after restart.' :
			'Rebuild this DataGrip project’s SQL source analysis after restart.';
		actions.append(cancel, restart, invalidate); footer.append(status, actions);
		dialog.append(header, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		let busy = false, closed = false;
		const finish = () => { if (busy || closed) return; closed = true; this.closeDialog = undefined;
			backdrop.remove(); previous?.focus?.(); };
		this.closeDialog = finish;
		cancel.addEventListener('click', finish);
		closeButton.addEventListener('click', finish);
		const setBusy = (value: boolean) => {
			busy = value; cancel.disabled = closeButton.disabled = restart.disabled = invalidate.disabled = value;
		};
		restart.addEventListener('click', () => {
			if (busy || closed) return;
			setBusy(true); status.textContent = 'Restarting without clearing caches…';
			void this.commands.executeCommand<{ status: string; message?: string }>(
				mode === 'java' ? 'rocketbrain.recovery.justRestart' : 'workbench.action.reloadWindow')
				.then(result => {
					setBusy(false);
					if (closed) return;
					if (mode === 'database' || result?.status === 'scheduled') finish();
					else status.textContent = `Restart failed; caches were not changed. ${result?.message || 'Try again.'}`;
				})
				.catch(error => { setBusy(false); if (!closed) status.textContent =
					`Restart failed; caches were not changed. ${error instanceof Error ? error.message : String(error)}`; });
		});
		invalidate.addEventListener('click', () => {
			if (busy || closed) return;
			setBusy(true); status.textContent = mode === 'java'
				? 'Reviewing this project’s Rocketbrain Java cache before restart…'
				: 'Rebuilding this DataGrip project’s SQL source analysis after restart…';
			void this.commands.executeCommand<{ status: string; message?: string }>(mode === 'java'
				? 'rocketbrain.recovery.invalidateAndRestart' : 'rocketbrain.db.projectAnalysis.invalidateAndRestart')
				.then(result => {
					setBusy(false);
					if (closed) return;
					if (result?.status === 'scheduled') finish();
					else status.textContent = `Cache invalidation did not start. ${result?.message || 'Review the project and try again.'}`;
				})
				.catch(error => { setBusy(false); if (!closed) status.textContent =
					`Cache invalidation did not start. ${error instanceof Error ? error.message : String(error)}`; });
		});
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(); }
			else if (event.key === 'Tab') {
				const focusable = [closeButton, cancel, restart, invalidate];
				if (event.shiftKey && document.activeElement === focusable[0]) {
					event.preventDefault(); focusable.at(-1)?.focus();
				} else if (!event.shiftKey && document.activeElement === focusable.at(-1)) {
					event.preventDefault(); focusable[0].focus();
				}
			}
		});
		document.defaultView?.requestAnimationFrame(() => invalidate.focus());
	}

	private syncQuickListCommands(): void {
		const wanted = new Set(this.quickLists.map(list => quickListCommandPrefix + list.id));
		for (const [id, disposable] of this.quickListCommands) {
			if (wanted.has(id)) continue;
			disposable.dispose(); this.quickListCommands.delete(id);
		}
		for (const id of wanted) {
			if (this.quickListCommands.has(id)) continue;
			try {
				const disposable = CommandsRegistry.registerCommand(id, () => this.openQuickList(id));
				this.quickListCommands.set(id, disposable);
			} catch { /* A conflicting command ID cannot replace an existing action. */ }
		}
	}

	private openQuickList(commandId: string): void {
		if (this.closeDialog || this.disposed) return;
		const list = this.quickLists.find(entry => quickListCommandPrefix + entry.id === commandId);
		if (!list) return;
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-quick-list-backdrop');
		const popup = this.element('div', 'rb-quick-list-popup');
		popup.setAttribute('role', 'menu'); popup.setAttribute('aria-label', list.name);
		popup.tabIndex = -1;
		const title = this.element('div', 'rb-quick-list-title'); title.textContent = list.name;
		popup.append(title);
		const buttons: HTMLButtonElement[] = [];
		const buttonCommands: string[] = [];
		let selected = 0;
		let closed = false;
		const finish = () => {
			if (closed) return;
			closed = true; if (this.closeDialog === finish) this.closeDialog = undefined;
			backdrop.remove(); previous?.focus?.();
		};
		const execute = (index: number) => {
			const item = buttons[index];
			if (!item || item.disabled) return;
			const command = buttonCommands[index];
			finish();
			if (command) void this.commands.executeCommand(command).catch(error => this.notifications.error(error));
		};
		let number = 0;
		for (const item of list.items) {
			if (item.separator) {
				const separator = this.element('hr', 'rb-quick-list-separator'); separator.setAttribute('role', 'separator');
				popup.append(separator); continue;
			}
			if (!item.command || number >= 36) continue;
			const label = MenuRegistry.getCommand(item.command)?.title ||
				CommandsRegistry.getCommand(item.command)?.metadata?.description;
			const text = typeof label === 'string' ? label : label?.value || item.command;
			const key = quickListActionNumber(number++);
			const button = this.element('button', 'rb-quick-list-item'); button.type = 'button';
			button.setAttribute('role', 'menuitem'); button.setAttribute('aria-keyshortcuts', key);
			button.textContent = `${key}  ${text}`;
			button.disabled = !CommandsRegistry.getCommand(item.command);
			button.addEventListener('click', () => execute(buttons.indexOf(button)));
			buttons.push(button); buttonCommands.push(item.command); popup.append(button);
		}
		if (!buttons.length) {
			const empty = this.element('p', 'rb-settings-note'); empty.textContent = 'This quick list has no actions.'; popup.append(empty);
		}
		backdrop.append(popup); this.root.append(backdrop); this.closeDialog = finish;
		const select = (index: number, direction: 1 | -1) => {
			if (!buttons.length) return;
			for (let visited = 0; visited < buttons.length; visited++) {
				const candidate = (index + visited * direction + buttons.length * 2) % buttons.length;
				if (!buttons[candidate].disabled) { selected = candidate; buttons[selected].focus(); return; }
			}
		};
		backdrop.addEventListener('click', event => { if (event.target === backdrop) finish(); });
		backdrop.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(); return; }
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault(); select(selected + (event.key === 'ArrowDown' ? 1 : -1),
					event.key === 'ArrowDown' ? 1 : -1); return;
			}
			if (event.key === 'Enter') { event.preventDefault(); execute(selected); return; }
			const index = [...'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'].indexOf(event.key.toUpperCase());
			if (index >= 0 && index < buttons.length) { event.preventDefault(); execute(index); }
		});
		const first = buttons.findIndex(button => !button.disabled);
		if (first >= 0) select(first, 1); else popup.focus();
	}

	private async openSettingsDialog(configuration: IConfigurationService, extensions: IExtensionsWorkbenchService,
		gallery: IExtensionGalleryService, enablement: IWorkbenchExtensionEnablementService,
		fileDialog: IFileDialogService, keybindings: IKeybindingService,
		keybindingEditing: IKeybindingEditingService, options: { page?: string; settingKey?: string; scope?: 'newProjects' } = {}): Promise<void> {
		if (this.closeDialog || this.disposed) return;
		const document = this.root.ownerDocument;
		const window = document.defaultView!;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-settings-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-settings-dialog');
		dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
		const forNewProjects = options.scope === 'newProjects';
		dialog.setAttribute('aria-label', forNewProjects ? 'Settings for New Projects' : 'Settings');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title');
		title.textContent = forNewProjects ? 'Settings for New Projects' : 'Settings';
		const closeButton = this.element('button', 'rb-clone-close'); closeButton.type = 'button';
		closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close');
		header.append(title, closeButton);
		const body = this.element('div', 'rb-settings-body');
		const sidebar = this.element('div', 'rb-settings-sidebar');
		const search = this.element('input', 'rb-settings-search'); search.type = 'search';
		search.placeholder = 'Search settings'; search.setAttribute('aria-label', 'Search settings');
		const tree = this.element('div', 'rb-settings-tree'); tree.setAttribute('role', 'tree');
		sidebar.append(search, tree);
		const content = this.element('div', 'rb-settings-content'); body.append(sidebar, content);
		const footer = this.element('div', 'rb-clone-footer rb-settings-footer');
		const status = this.element('span', 'rb-settings-status'); status.setAttribute('role', 'status');
		const actions = this.element('div', 'rb-clone-actions');
		const restart = this.element('button', 'rb-clone-button'); restart.type = 'button';
		const cancel = this.element('button', 'rb-clone-button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
		const apply = this.element('button', 'rb-clone-button'); apply.type = 'button'; apply.textContent = 'Apply';
		const ok = this.element('button', 'rb-clone-button rb-clone-primary'); ok.type = 'button'; ok.textContent = 'OK';
		actions.append(restart, cancel, apply, ok); footer.append(status, actions);
		dialog.append(header, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		const available = new Set(configuration.keys().default);
		const fieldAvailable = (field: SettingField) => field.source === 'layout' || available.has(field.key);
		const pages = settingsPages.filter(page =>
			(!page.mode || this.currentMode() === page.mode) &&
			(!page.desktopOnly || this.context.getContextKeyValue('rocketbrain.desktopUpdaterAvailable') === true) &&
			(forNewProjects ? page.newProjectOnly === true : page.newProjectOnly !== true) && (
			page.id === 'version-control' || page.id === 'github-accounts' ||
			page.id === 'plugins' || page.id === 'keymap' || page.id === 'quick-lists' ||
			page.note || page.fields.some(fieldAvailable)));
		const layoutValue = (key: string): boolean | string => {
			if (key === mainMenuPlacementStorageKey) return this.mainMenuPlacement;
			if (key === 'rocketbrain.workbench.compactMode') return this.compactMode;
			if (key === keepPopupsOpenForToggleItemsStorageKey) return this.keepPopupsOpenForToggleItems;
			if (key === hideToolWindowsOnEditorTabDoubleClickStorageKey) return this.hideToolWindowsOnEditorTabDoubleClick;
			if (key === 'rocketbrain.workbench.toolWindowBarsVisible') return this.layout.isVisible(Parts.ACTIVITYBAR_PART);
			throw new Error(`Unknown layout setting: ${key}`);
		};
		const applyLayoutValue = (key: string, value: boolean): void => {
			if (key === 'rocketbrain.workbench.compactMode') {
				if (this.compactMode !== value) this.toggleCompactMode();
			} else if (key === keepPopupsOpenForToggleItemsStorageKey) {
				this.layoutStorage?.setItem(key, String(value));
				this.keepPopupsOpenForToggleItems = value;
			} else if (key === hideToolWindowsOnEditorTabDoubleClickStorageKey) {
				this.layoutStorage?.setItem(key, String(value));
				this.hideToolWindowsOnEditorTabDoubleClick = value;
			} else if (key === 'rocketbrain.workbench.toolWindowBarsVisible') {
				if (this.layout.isVisible(Parts.ACTIVITYBAR_PART) !== value) this.toggleToolWindowBars();
			} else throw new Error(`Unknown layout setting: ${key}`);
		};
		type Target = ConfigurationTarget.USER | ConfigurationTarget.WORKSPACE;
		type SettingDraft = { field: SettingField; value: string | boolean; target: Target };
		type PluginDraft = { kind: 'enable' | 'disable' | 'install' | 'disk'; extension?: IExtension; uri?: URI };
		type KeybindingDraft = { kind: 'add' | 'edit' | 'remove' | 'reset'; item: ResolvedKeybindingItem;
			key?: string; when?: string; conflictReviewed?: boolean };
		type ImportedKeymapEntry = { id: string; actionId: string; command: string; defaultKey: string;
			key: string; label: string };
		type ImportedKeymapPreview = { token: string; source: string; name: string;
			entries: ImportedKeymapEntry[]; skipped: number };
		type IdeaMapping = { directory: string; vcs: 'Git' | 'None'; valid?: boolean };
		type IdeaMappingDraft = { mappings: IdeaMapping[]; ignoredRoots: string[] };
		type DatabaseMappingDraft = { revision: string; mappings: IdeaMapping[]; ignoredRoots: string[] };
		const drafts = new Map<string, SettingDraft>();
		const pluginDrafts = new Map<string, PluginDraft>();
		const keybindingDrafts = new Map<string, KeybindingDraft>();
		let toolbarDraft: ToolbarState | undefined;
		let ideaMappingDraft: IdeaMappingDraft | undefined;
		let ideaMappingSelection = -1;
		let databaseMappingDraft: DatabaseMappingDraft | undefined;
		let databaseMappingSelection = -1;
		let databaseMappingRenderGeneration = 0;
		let githubAccountsRenderGeneration = 0;
		let githubAccountSelection: string | undefined;
		let closeGithubAccountDialog: (() => void) | undefined;
		let toolbarSection: ToolbarSection = this.currentMode() === 'database' ? 'database' : 'java';
		let toolbarIndex = -1;
		let mainMenuDraft: MainMenuState | undefined;
		let quickListDraft: RocketbrainQuickList[] | undefined;
		let todoDraft: TodoSettingsDraft | undefined;
		let fileColorsDraft: FileColorsState | undefined;
		const fileColorsProjectKey = this.fileColorsStorageKey();
		let fileColorScopes: { id: string; name: string }[] = [{ id: 'files', name: 'Files' }];
		let fileColorScopeRequest = 0;
		let todoSelectedPattern = -1, todoSelectedFilter = -1;
		let closeTodoChildDialog: (() => void) | undefined;
		let fileScopeDraft: DataGripFileScopeDraft | undefined;
		let fileScopeSelectedId: string | undefined;
		let fileScopeLoadGeneration = 0;
		let closeFileScopeChildDialog: (() => void) | undefined;
		let quickListSelectedId: string | undefined;
		let quickListSelectedItem = -1;
		let closeQuickListActionPicker: (() => void) | undefined;
		let mainMenuSection: MainMenuSection = 'view';
		let mainMenuIndex = -1;
		let customizationKind: 'toolbar' | 'menu' = 'toolbar';
		let keymapSearch = '';
		let expandedKeymapRow: string | undefined;
		let keymapImportPreview: ImportedKeymapPreview | undefined;
		let keymapImportSources: { id: string; label: string; older: boolean }[] | undefined;
		const keymapImportSelected = new Set<string>();
		let keymapImportSequence = 0;
		const settingPage = pages.find(page => page.fields.some(field => field.key === options.settingKey));
		let selectedPage = pages.some(page => page.id === options.page) ? options.page!
			: settingPage?.id || pages[0]?.id || 'plugins';
		let initialSettingFocus: HTMLElement | undefined;
		let target: Target = ConfigurationTarget.USER;
		let pluginTab: 'installed' | 'bundled' | 'marketplace' = 'installed';
		let pluginSearch = '';
		let selectedPlugin: string | undefined;
		let installed: IExtension[] = [];
		let marketplace: IExtension[] = [];
		let marketplaceProblem = '';
		let gallerySequence = 0;
		let galleryTimer: number | undefined;
		let galleryCancellation: CancellationTokenSource | undefined;
		let busy = false, closed = false;
		let message = '';
		if (options.settingKey && !settingPage) message = `${options.settingKey} is not available in this Settings screen.`;
		const subscriptions = new DisposableStore();
		const hasPending = () => drafts.size > 0 || pluginDrafts.size > 0 || keybindingDrafts.size > 0 ||
			Boolean(toolbarDraft) || Boolean(mainMenuDraft) || Boolean(ideaMappingDraft) || Boolean(databaseMappingDraft) ||
			Boolean(quickListDraft) || Boolean(todoDraft) || fileScopeDraft?.dirty === true || Boolean(fileColorsDraft);
		const runtimeAction = () => installed.map(extension => extension.runtimeState?.action)
			.find(action => action === 'reloadWindow' || action === 'restartExtensions');
		const updateFooter = () => {
			status.textContent = message || (hasPending() ? `${drafts.size + pluginDrafts.size + keybindingDrafts.size +
				(toolbarDraft ? 1 : 0) + (mainMenuDraft ? 1 : 0) + (ideaMappingDraft ? 1 : 0) +
				(databaseMappingDraft ? 1 : 0) + (quickListDraft ? 1 : 0) + (todoDraft ? 1 : 0) +
				(fileScopeDraft?.dirty ? 1 : 0) + (fileColorsDraft ? 1 : 0)} pending changes` : '');
			apply.disabled = busy || !hasPending(); cancel.disabled = busy; ok.disabled = busy;
			const action = runtimeAction();
			restart.hidden = !action; restart.disabled = busy || hasPending();
			restart.textContent = action === 'reloadWindow' ? 'Restart Application' : 'Restart Extensions';
		};
		const finish = () => {
			if (closed || busy) return;
			closeQuickListActionPicker?.();
			closeTodoChildDialog?.();
			closeFileScopeChildDialog?.();
			fileScopeLoadGeneration++;
			if (closeGithubAccountDialog) void this.commands.executeCommand('rocketbrain.cancelCloneAuthentication').then(undefined, () => {});
			closeGithubAccountDialog?.();
			closed = true; this.closeDialog = undefined;
			keymapImportSequence++;
			if (keymapImportPreview) void this.commands.executeCommand('rocketbrain.desktop.jetbrainsKeymap.cancel', keymapImportPreview.token);
			keymapImportPreview = undefined;
			if (galleryTimer !== undefined) window.clearTimeout(galleryTimer);
			galleryCancellation?.cancel(); galleryCancellation?.dispose(); subscriptions.dispose();
			drafts.clear(); pluginDrafts.clear(); keybindingDrafts.clear(); toolbarDraft = undefined;
			mainMenuDraft = undefined; ideaMappingDraft = undefined; databaseMappingDraft = undefined;
			quickListDraft = undefined;
			todoDraft = undefined;
			fileScopeDraft = undefined;
			fileColorsDraft = undefined; fileColorScopeRequest++;
			backdrop.remove(); previous?.focus?.();
		};
		this.closeDialog = finish;
		const refreshInstalled = async () => {
			try { await extensions.whenInitialized; installed = await extensions.queryLocal(); }
			catch (error) { message = `Installed extensions could not be read: ${String(error)}`; installed = []; }
			if (!closed && selectedPage === 'plugins') renderPage();
			updateFooter();
		};
		const searchMarketplace = async () => {
			galleryCancellation?.cancel(); galleryCancellation?.dispose();
			const sequence = ++gallerySequence;
			marketplace = []; marketplaceProblem = '';
			if (!gallery.isEnabled()) {
				marketplaceProblem = 'No compatible extension repository is configured for this build.';
				if (!closed && selectedPage === 'plugins') renderPage(); return;
			}
			if (!pluginSearch.trim()) {
				marketplaceProblem = 'Search the configured extension repository.';
				if (!closed && selectedPage === 'plugins') renderPage(); return;
			}
			const cancellation = new CancellationTokenSource(); galleryCancellation = cancellation;
			marketplaceProblem = 'Searching…';
			try {
				const results = await extensions.queryGallery({ text: pluginSearch.trim(), pageSize: 50 }, cancellation.token);
				if (sequence !== gallerySequence || closed) return;
				marketplace = results.firstPage;
				marketplaceProblem = marketplace.length ? '' : 'No compatible extensions found.';
			} catch (error) {
				if (sequence !== gallerySequence || closed) return;
				marketplaceProblem = `Extension search failed: ${String(error)}`;
			} finally {
				cancellation.dispose();
				if (galleryCancellation === cancellation) galleryCancellation = undefined;
				if (!closed && selectedPage === 'plugins') renderPage();
			}
		};
		const loadFileColorScopes = async (): Promise<void> => {
			const request = ++fileColorScopeRequest;
			try {
				const state = await this.commands.executeCommand<{ scopes?: { id: string; name: string }[] }>(
					'rocketbrain.db.fileScopesState');
				if (closed || request !== fileColorScopeRequest) return;
				fileColorScopes = [{ id: 'files', name: 'Files' },
					...(Array.isArray(state?.scopes) ? state.scopes.filter(scope =>
						typeof scope?.id === 'string' && /^scope:[A-Za-z0-9_-]{1,80}$/.test(scope.id) &&
						typeof scope.name === 'string' && scope.name.length <= 80).slice(0, 32) : [])];
			} catch {
				if (closed || request !== fileColorScopeRequest) return;
				fileColorScopes = [{ id: 'files', name: 'Files' }];
			}
			if (selectedPage === 'file-colors') renderPage();
		};
		const renderNavigation = () => {
			const term = search.value.trim().toLocaleLowerCase();
			const visible = pages.filter(page => !term || page.path.join(' ').toLocaleLowerCase().includes(term) ||
				page.fields.some(field => `${field.label} ${field.key}`.toLocaleLowerCase().includes(term)));
			if (!visible.some(page => page.id === selectedPage) && visible.length) selectedPage = visible[0].id;
			tree.replaceChildren();
			let currentGroup = '';
			for (const page of visible) {
				const group = page.path[0];
				if (page.path.length > 1 && group !== currentGroup) {
					currentGroup = group;
					const heading = this.element('div', 'rb-settings-group'); heading.textContent = group; tree.append(heading);
				}
				const item = this.element('button', 'rb-settings-page'); item.type = 'button';
				item.textContent = page.path[page.path.length - 1]; item.setAttribute('role', 'treeitem');
				item.setAttribute('aria-label', page.path.join(' > '));
				item.classList.toggle('rb-settings-page-nested', page.path.length > 2);
				item.setAttribute('aria-selected', String(page.id === selectedPage));
				item.classList.toggle('rb-settings-page-selected', page.id === selectedPage);
				item.addEventListener('click', () => {
					selectedPage = page.id; renderNavigation(); renderPage();
					if (page.id === 'file-colors') void loadFileColorScopes();
				});
				tree.append(item);
			}
			if (!visible.length) {
				const empty = this.element('p', 'rb-settings-empty'); empty.textContent = 'No matching settings.'; tree.append(empty);
			}
			renderPage();
		};
		const renderPluginPage = () => {
			const heading = this.element('h3', 'rb-settings-heading'); heading.textContent = 'Plugins'; content.append(heading);
			const note = this.element('p', 'rb-settings-note');
			note.textContent = 'Manage compatible Code OSS extensions. JetBrains plugin archives are not supported.';
			content.append(note);
			const toolbar = this.element('div', 'rb-settings-plugin-toolbar');
			for (const [id, label] of [['installed', 'Installed'], ['bundled', 'Bundled'], ['marketplace', 'Marketplace']] as const) {
				const tab = this.element('button', 'rb-settings-plugin-tab'); tab.type = 'button'; tab.textContent = label;
				tab.setAttribute('aria-pressed', String(pluginTab === id));
				tab.classList.toggle('rb-settings-plugin-tab-active', pluginTab === id);
				tab.addEventListener('click', () => { pluginTab = id; selectedPlugin = undefined; renderPage();
					if (id === 'marketplace') void searchMarketplace(); });
				toolbar.append(tab);
			}
			const installDisk = this.element('button', 'rb-clone-button'); installDisk.type = 'button';
			installDisk.textContent = 'Install from Disk…'; installDisk.disabled = busy;
			installDisk.addEventListener('click', async () => {
				if (busy || closed) return;
				const picked = await fileDialog.showOpenDialog({ title: 'Install Code OSS extension from disk',
					canSelectFiles: true, canSelectFolders: false, canSelectMany: false,
					filters: [{ name: 'VS Code Extension', extensions: ['vsix'] }], availableFileSystems: ['file'] });
				const uri = picked?.[0];
				if (!uri || closed) return;
				if (uri.scheme !== 'file' || !uri.fsPath.toLocaleLowerCase().endsWith('.vsix')) {
					message = 'Choose a local .vsix extension package.'; updateFooter(); return;
				}
				pluginDrafts.set(`disk:${uri.toString()}`, { kind: 'disk', uri });
				message = `${uri.fsPath.split(/[\\/]/).pop()} is pending installation.`;
				updateFooter(); renderPage();
			});
			toolbar.append(installDisk); content.append(toolbar);
			const pluginFilter = this.element('input', 'rb-settings-plugin-search'); pluginFilter.type = 'search';
			pluginFilter.placeholder = pluginTab === 'marketplace' ? 'Search extensions' : 'Search installed extensions';
			pluginFilter.setAttribute('aria-label', pluginFilter.placeholder); pluginFilter.value = pluginSearch;
			content.append(pluginFilter);
			const layout = this.element('div', 'rb-settings-plugin-layout');
		const list = this.element('div', 'rb-settings-plugin-list');
		const details = this.element('div', 'rb-settings-plugin-details');
		layout.append(list, details); content.append(layout);
		const renderPlugins = () => {
			list.replaceChildren(); details.replaceChildren();
			const source = pluginTab === 'marketplace' ? marketplace : installed.filter(extension =>
				pluginTab === 'bundled' ? extension.isBuiltin : !extension.isBuiltin);
			const term = pluginSearch.trim().toLocaleLowerCase();
			const rows = source.filter(extension => !term || `${extension.displayName} ${extension.identifier.id} ${extension.publisher}`
				.toLocaleLowerCase().includes(term)).sort((a, b) => a.displayName.localeCompare(b.displayName));
			for (const extension of rows) {
				const item = this.element('button', 'rb-settings-plugin-row'); item.type = 'button';
				item.textContent = extension.displayName || extension.identifier.id;
				item.setAttribute('aria-pressed', String(selectedPlugin === extension.identifier.id));
				item.addEventListener('click', () => { selectedPlugin = extension.identifier.id; renderPlugins(); });
				list.append(item);
			}
			if (pluginTab === 'marketplace' && marketplaceProblem) {
				const problem = this.element('p', 'rb-settings-note'); problem.textContent = marketplaceProblem; list.append(problem);
			}
			if (pluginTab !== 'marketplace' && !rows.length) {
				const empty = this.element('p', 'rb-settings-note'); empty.textContent = 'No installed extensions match.'; list.append(empty);
			}
			const extension = rows.find(item => item.identifier.id === selectedPlugin) || rows[0];
			if (!extension) return;
			selectedPlugin = extension.identifier.id;
			const name = this.element('h4', 'rb-settings-plugin-name'); name.textContent = extension.displayName;
			const publisher = this.element('p', 'rb-settings-note');
			publisher.textContent = `${extension.publisherDisplayName || extension.publisher} · ${extension.version}`;
			const description = this.element('p', 'rb-settings-plugin-description'); description.textContent = extension.description;
			details.append(name, publisher, description);
			const id = extension.identifier.id;
			const draft = pluginDrafts.get(id);
			if (pluginTab === 'marketplace') {
				const already = installed.some(item => item.identifier.id.toLocaleLowerCase() === id.toLocaleLowerCase());
				const button = this.element('button', 'rb-clone-button'); button.type = 'button';
				button.textContent = already ? 'Installed' : draft?.kind === 'install' ? 'Remove pending install' : 'Install';
				button.disabled = already || busy;
				button.addEventListener('click', () => {
					if (draft?.kind === 'install') pluginDrafts.delete(id);
					else pluginDrafts.set(id, { kind: 'install', extension });
					message = ''; updateFooter(); renderPlugins();
				});
				details.append(button);
			} else {
				const local = extension.local;
				const enabled = local ? enablement.isEnabled(local) : false;
				const planned = draft?.kind === 'enable' ? true : draft?.kind === 'disable' ? false : enabled;
				const state = this.element('p', 'rb-settings-note');
				state.textContent = draft ? `Pending: ${planned ? 'enable' : 'disable'}` : enabled ? 'Enabled' : 'Disabled';
				details.append(state);
				const button = this.element('button', 'rb-clone-button'); button.type = 'button';
				button.textContent = planned ? 'Disable' : 'Enable';
				button.disabled = busy || !local || id.toLocaleLowerCase() === 'rocketbrain-local.rocketbrain' ||
					!enablement.canChangeEnablement(local);
				button.addEventListener('click', () => {
					if (!local) return;
					const next = !planned;
					if (next === enabled) pluginDrafts.delete(id);
					else pluginDrafts.set(id, { kind: next ? 'enable' : 'disable', extension });
					message = ''; updateFooter(); renderPlugins();
				});
				details.append(button);
			}
		};
		pluginFilter.addEventListener('input', () => {
			pluginSearch = pluginFilter.value;
			if (pluginTab === 'marketplace') {
				if (galleryTimer !== undefined) window.clearTimeout(galleryTimer);
				galleryTimer = window.setTimeout(() => { void searchMarketplace(); }, 250);
			} else renderPlugins();
		});
		renderPlugins();
		};
		const keymapCategories = ['Editor Actions', 'Main Menu', 'Tool Windows', 'External Tools',
			'Version Control Systems', 'External Build Systems', 'Debugger Actions', 'Macros',
			'Intentions', 'Quick Lists', 'Plugins', 'Other'];
		const keymapCategory = (command: string): string => {
			if (/^(quickfix|editor\.action\.quickfix|rocketbrain\.java\.intention)/i.test(command)) return 'Intentions';
			if (/^(editor\.|type$|deleteLeft$|deleteRight$|cursor|select|undo$|redo$)/i.test(command)) return 'Editor Actions';
			if (/^(workbench\.action\.(files|open|close|save|quickOpen|showCommands|navigate|goto|terminal)|rocketbrain\.desktop\.(open|settings))/i.test(command)) return 'Main Menu';
			if (/^(workbench\.view\.|workbench\.action\.(toggle.*View|focus.*View)|rocketbrain\.desktop\.(focus|toggle.*Tool))/i.test(command)) return 'Tool Windows';
			if (/^(git\.|scm\.|workbench\.view\.scm)/i.test(command)) return 'Version Control Systems';
			if (/^(workbench\.action\.tasks|task\.|rocketbrain\.(maven|gradle|build))/i.test(command)) return 'External Build Systems';
			if (/^(workbench\.action\.debug|editor\.debug|debug\.|rocketbrain\.debug)/i.test(command)) return 'Debugger Actions';
			if (/macro/i.test(command)) return 'Macros';
			if (/quicklist/i.test(command)) return 'Quick Lists';
			if (/^(workbench\.action\.terminal|external)/i.test(command)) return 'External Tools';
			if (/^(rocketbrain\.|extension\.)/i.test(command)) return 'Plugins';
			return 'Other';
		};
		const keymapActionLabel = (command: string): string => {
			if (command.startsWith(quickListCommandPrefix)) {
				const list = this.quickLists.find(entry => quickListCommandPrefix + entry.id === command);
				if (list) return list.name;
			}
			const candidate = MenuRegistry.getCommand(command)?.title || CommandsRegistry.getCommand(command)?.metadata?.description;
			return typeof candidate === 'string' ? candidate : candidate?.value || command;
		};
		const todoIcons = ['tasklist', 'warning', 'info', 'question', 'star'];
		const readTodoState = (): TodoSettingsDraft => {
			const rawPatterns = configuration.getValue<TodoPatternSetting[]>('rocketbrain.database.todoPatterns');
			const patterns = Array.isArray(rawPatterns) ? rawPatterns.filter(row => row &&
				typeof row.id === 'string' && typeof row.pattern === 'string' &&
				typeof row.caseSensitive === 'boolean' && typeof row.icon === 'string')
				.map(row => ({ id: row.id, pattern: row.pattern, icon: row.icon, caseSensitive: row.caseSensitive }))
				: [{ id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false },
					{ id: 'fixme', pattern: '\\bFIXME\\b.*', icon: 'warning', caseSensitive: false }];
			const rawFilters = configuration.getValue<TodoFilterSetting[]>('rocketbrain.database.todoFilters');
			const filters = Array.isArray(rawFilters) ? rawFilters.filter(row => row &&
				typeof row.name === 'string' && Array.isArray(row.patterns))
				.map(row => ({ name: row.name, patterns: [...row.patterns] })) : [];
			return { patterns, filters };
		};
		const todoState = () => todoDraft ?? readTodoState();
		const editTodo = () => {
			if (!todoDraft) todoDraft = readTodoState();
			return todoDraft;
		};
		const validTodoPattern = (value: string) => {
			if (!value.trim() || value.length > 256 || /[\x00-\x1f\x7f]/u.test(value) || /[()|{}]/u.test(value) ||
				/\\[1-9]/u.test(value)) return false;
			const leading = value.endsWith('.*') ? value.slice(0, -2) : value;
			if ((leading.match(/[+*?]/gu) || []).length > 1) return false;
			try { new RegExp(value); return true; } catch { return false; }
		};
		const validateTodo = (state: TodoSettingsDraft): string | undefined => {
			if (state.patterns.length > 64 || state.filters.length > 32) return 'Too many TODO patterns or filters.';
			const ids = new Set<string>();
			for (const row of state.patterns) {
				if (!/^[A-Za-z0-9_-]{1,64}$/u.test(row.id) || ids.has(row.id) ||
					!validTodoPattern(row.pattern) || !todoIcons.includes(row.icon)) return 'A TODO pattern is invalid.';
				ids.add(row.id);
			}
			const names = new Set<string>();
			for (const row of state.filters) {
				const name = row.name.trim().toLocaleLowerCase();
				if (!name || row.name.length > 80 || names.has(name) || !row.patterns.length ||
					new Set(row.patterns).size !== row.patterns.length || row.patterns.some(id => !ids.has(id))) {
					return 'A TODO filter is invalid or names an unavailable pattern.';
				}
				names.add(name);
			}
			return undefined;
		};
		const openTodoEditor = (kind: 'pattern' | 'filter', index: number) => {
			if (closeTodoChildDialog) return;
			const state = todoState();
			const childBackdrop = this.element('div', 'rb-clone-backdrop rb-todo-child-backdrop');
			const child = this.element('div', 'rb-clone-dialog rb-todo-child-dialog');
			child.setAttribute('role', 'dialog'); child.setAttribute('aria-modal', 'true');
			const editing = index >= 0;
			const title = this.element('h3', 'rb-settings-heading');
			title.textContent = `${editing ? 'Edit' : 'Add'} ${kind === 'pattern' ? 'Pattern' : 'Filter'}`;
			child.setAttribute('aria-label', title.textContent);
			child.append(title);
			const field = (labelText: string, value: string) => {
				const row = this.element('label', 'rb-settings-field');
				const caption = this.element('span', 'rb-settings-field-name'); caption.textContent = labelText;
				const input = this.element('input', 'rb-settings-input'); input.type = 'text'; input.value = value;
				input.setAttribute('aria-label', labelText);
				row.append(caption, input); child.append(row); return input;
			};
			let patternInput: HTMLInputElement | undefined, iconInput: HTMLSelectElement | undefined;
			let caseInput: HTMLInputElement | undefined, nameInput: HTMLInputElement | undefined;
			const selectedIds = new Set<string>(editing && kind === 'filter' ? state.filters[index].patterns : []);
			if (kind === 'pattern') {
				patternInput = field('Pattern', editing ? state.patterns[index].pattern : '');
				const iconRow = this.element('label', 'rb-settings-field');
				const iconLabel = this.element('span', 'rb-settings-field-name'); iconLabel.textContent = 'Icon';
				iconInput = this.element('select', 'rb-clone-select'); iconInput.setAttribute('aria-label', 'Icon');
				for (const icon of todoIcons) {
					const option = this.element('option', ''); option.value = icon; option.textContent = icon;
					iconInput.append(option);
				}
				iconInput.value = editing ? state.patterns[index].icon : 'tasklist';
				iconRow.append(iconLabel, iconInput); child.append(iconRow);
				const caseRow = this.element('label', 'rb-settings-field');
				const caseLabel = this.element('span', 'rb-settings-field-name'); caseLabel.textContent = 'Case sensitive';
				caseInput = this.element('input', ''); caseInput.type = 'checkbox';
				caseInput.checked = editing ? state.patterns[index].caseSensitive : false;
				caseInput.setAttribute('aria-label', 'Case sensitive'); caseRow.append(caseLabel, caseInput); child.append(caseRow);
			} else {
				nameInput = field('Name', editing ? state.filters[index].name : '');
				const choices = this.element('div', 'rb-todo-pattern-choices');
				choices.setAttribute('aria-label', 'Patterns');
				for (const pattern of state.patterns) {
					const row = this.element('label', 'rb-todo-pattern-choice');
					const box = this.element('input', ''); box.type = 'checkbox'; box.checked = selectedIds.has(pattern.id);
					box.setAttribute('aria-label', pattern.pattern);
					box.addEventListener('change', () => box.checked ? selectedIds.add(pattern.id) : selectedIds.delete(pattern.id));
					const caption = this.element('span', ''); caption.textContent = pattern.pattern;
					row.append(box, caption); choices.append(row);
				}
				child.append(choices);
			}
			const childStatus = this.element('div', 'rb-settings-status'); childStatus.setAttribute('role', 'status');
			const actions = this.element('div', 'rb-clone-actions');
			const cancelChild = this.element('button', 'rb-clone-button'); cancelChild.type = 'button'; cancelChild.textContent = 'Cancel';
			const save = this.element('button', 'rb-clone-button rb-clone-primary'); save.type = 'button'; save.textContent = 'OK';
			const close = () => { childBackdrop.remove(); closeTodoChildDialog = undefined; };
			closeTodoChildDialog = close;
			cancelChild.addEventListener('click', close);
			save.addEventListener('click', () => {
				if (kind === 'pattern') {
					const expression = patternInput!.value.trim();
					if (!validTodoPattern(expression)) { childStatus.textContent = 'Enter a valid bounded regular expression.'; return; }
					const next = editTodo();
					const id = editing ? next.patterns[index].id : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
					const row = { id, pattern: expression, icon: iconInput!.value, caseSensitive: caseInput!.checked };
					if (editing) next.patterns[index] = row; else { next.patterns.push(row); todoSelectedPattern = next.patterns.length - 1; }
				} else {
					const name = nameInput!.value.trim();
					if (!name || name.length > 80 || !selectedIds.size ||
						state.filters.some((row, position) => position !== index && row.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
						childStatus.textContent = 'Enter a unique name and select at least one pattern.'; return;
					}
					const next = editTodo(); const row = { name, patterns: [...selectedIds] };
					if (editing) next.filters[index] = row; else { next.filters.push(row); todoSelectedFilter = next.filters.length - 1; }
				}
				close(); message = ''; renderPage(); updateFooter();
			});
			actions.append(cancelChild, save); child.append(childStatus, actions); childBackdrop.append(child); this.root.append(childBackdrop);
			childBackdrop.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
				else if (event.key === 'Enter' && document.activeElement !== cancelChild) {
					event.preventDefault(); event.stopPropagation(); save.click();
				}
			});
			(patternInput || nameInput)?.focus();
		};
		const renderTodoPage = () => {
			const heading = this.element('h3', 'rb-settings-heading'); heading.textContent = 'Editor › TODO'; content.append(heading);
			const multiline = this.element('label', 'rb-settings-field');
			const caption = this.element('span', 'rb-settings-field-name');
			caption.textContent = 'Treat the indented text on the following lines as part of the same TODO';
			const checkbox = this.element('input', ''); checkbox.type = 'checkbox'; checkbox.setAttribute('aria-label', caption.textContent);
			const multilineKey = 'rocketbrain.database.todoMultiline';
			checkbox.checked = Boolean(drafts.get(`${ConfigurationTarget.USER}:${multilineKey}`)?.value ??
				configuration.getValue<boolean>(multilineKey));
			checkbox.addEventListener('change', () => {
				drafts.set(`${ConfigurationTarget.USER}:${multilineKey}`, { field: settingsPages.find(page => page.id === 'todo')!.fields[0],
					value: checkbox.checked, target: ConfigurationTarget.USER }); message = ''; updateFooter();
			});
			multiline.append(caption, checkbox); content.append(multiline);
			const state = todoState();
			const section = (kind: 'pattern' | 'filter') => {
				const rows = kind === 'pattern' ? state.patterns : state.filters;
				if (kind === 'pattern' && (todoSelectedPattern < 0 || todoSelectedPattern >= rows.length)) {
					todoSelectedPattern = rows.length ? 0 : -1;
				} else if (kind === 'filter' && (todoSelectedFilter < 0 || todoSelectedFilter >= rows.length)) {
					todoSelectedFilter = rows.length ? 0 : -1;
				}
				const selected = kind === 'pattern' ? todoSelectedPattern : todoSelectedFilter;
				const label = kind === 'pattern' ? 'Patterns' : 'Filters';
				const wrapper = this.element('section', 'rb-todo-settings-section');
				const name = this.element('h4', ''); name.textContent = label; wrapper.append(name);
				const list = this.element('div', 'rb-todo-settings-list'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', label);
				rows.forEach((row, index) => {
					const button = this.element('button', 'rb-settings-quick-list-row'); button.type = 'button';
					button.setAttribute('role', 'option'); button.setAttribute('aria-selected', String(index === selected));
					button.textContent = kind === 'pattern' ? `${(row as TodoPatternSetting).pattern}  ·  ${(row as TodoPatternSetting).caseSensitive ? 'Aa' : 'aa'}`
						: `${(row as TodoFilterSetting).name}  ·  ${(row as TodoFilterSetting).patterns.length} pattern(s)`;
					button.addEventListener('click', () => {
						if (kind === 'pattern') todoSelectedPattern = index; else todoSelectedFilter = index;
						renderPage();
					});
					button.addEventListener('dblclick', () => openTodoEditor(kind, index)); list.append(button);
				});
				const controls = this.element('div', 'rb-settings-quick-list-tools');
				const add = this.element('button', 'rb-clone-button'); add.type = 'button'; add.textContent = 'Add';
				const edit = this.element('button', 'rb-clone-button'); edit.type = 'button'; edit.textContent = 'Edit';
				const remove = this.element('button', 'rb-clone-button'); remove.type = 'button'; remove.textContent = 'Remove';
				add.disabled = rows.length >= (kind === 'pattern' ? 64 : 32);
				edit.disabled = selected < 0 || selected >= rows.length;
				remove.disabled = edit.disabled;
				add.addEventListener('click', () => openTodoEditor(kind, -1));
				edit.addEventListener('click', () => { if (!edit.disabled) openTodoEditor(kind, selected); });
				remove.addEventListener('click', () => {
					if (remove.disabled) return;
					const next = editTodo();
					if (kind === 'pattern') {
						const [removed] = next.patterns.splice(selected, 1);
						next.filters = next.filters.map(row => ({ ...row, patterns: row.patterns.filter(id => id !== removed.id) }))
							.filter(row => row.patterns.length);
						todoSelectedPattern = Math.min(selected, next.patterns.length - 1);
					} else { next.filters.splice(selected, 1); todoSelectedFilter = Math.min(selected, next.filters.length - 1); }
					message = ''; renderPage(); updateFooter();
				});
				list.addEventListener('keydown', event => {
					if (event.altKey && event.key === 'Insert') { event.preventDefault(); add.click(); }
					else if (event.altKey && event.key === 'Delete') { event.preventDefault(); remove.click(); }
					else if (event.key === 'Enter') { event.preventDefault(); edit.click(); }
				});
				controls.append(add, edit, remove); wrapper.append(list, controls); content.append(wrapper);
			};
			section('pattern'); section('filter');
		};
		const renderFileScopesPage = async () => {
			const heading = this.element('h3', 'rb-settings-heading');
			heading.textContent = 'Appearance & Behavior › Scopes'; content.append(heading);
			if (!fileScopeDraft) {
				const loading = this.element('p', 'rb-settings-note'); loading.textContent = 'Loading file scopes…'; content.append(loading);
				const request = ++fileScopeLoadGeneration;
				try {
					const state = await this.commands.executeCommand<{ revision: number; scopes: DataGripFileScopeSetting[]; problem?: string }>(
						'rocketbrain.db.fileScopesState');
					if (closed || selectedPage !== 'file-scopes' || request !== fileScopeLoadGeneration) return;
					if (!state || !Number.isSafeInteger(state.revision) || !Array.isArray(state.scopes)) {
						loading.textContent = 'File scopes are unavailable in this project.'; return;
					}
					fileScopeDraft = { revision: state.revision, scopes: state.scopes.map(scope => ({ ...scope })), dirty: false };
					fileScopeSelectedId = fileScopeDraft.scopes.some(scope => scope.id === fileScopeSelectedId)
						? fileScopeSelectedId : fileScopeDraft.scopes[0]?.id;
					if (state.problem) message = state.problem;
					renderPage(); updateFooter();
				} catch (error) {
					if (!closed && selectedPage === 'file-scopes' && request === fileScopeLoadGeneration) {
						loading.textContent = `File scopes could not be loaded: ${String(error)}`;
					}
				}
				return;
			}
			const note = this.element('p', 'rb-settings-note');
			note.textContent = 'Local scopes are saved for this project. Pattern supports file:*.sql, file:folder/*, file:folder//*, || and &&! exclusions. Shared scopes and references are not available.';
			content.append(note);
			const wrapper = this.element('div', 'rb-file-scopes-settings');
			const list = this.element('nav', 'rb-scopes-list'); list.setAttribute('aria-label', 'File scopes');
			const editor = this.element('div', 'rb-scopes-editor'); wrapper.append(list, editor); content.append(wrapper);
			const selected = fileScopeDraft.scopes.find(scope => scope.id === fileScopeSelectedId);
			for (const scope of fileScopeDraft.scopes) {
				const item = this.element('button', 'rb-scopes-list-item' + (scope.id === fileScopeSelectedId ? ' rb-scopes-selected' : ''));
				item.type = 'button'; item.textContent = scope.name;
				item.setAttribute('aria-current', String(scope.id === fileScopeSelectedId));
				item.addEventListener('click', () => { fileScopeSelectedId = scope.id; renderPage(); }); list.append(item);
			}
			const add = this.element('button', 'rb-scopes-add'); add.type = 'button'; add.textContent = 'Add Scope';
			add.disabled = fileScopeDraft.scopes.length >= 32;
			add.addEventListener('click', () => {
				if (add.disabled || closeFileScopeChildDialog) return;
				const backdrop = this.element('div', 'rb-clone-backdrop rb-todo-child-backdrop');
				const child = this.element('div', 'rb-clone-dialog rb-todo-child-dialog');
				child.setAttribute('role', 'dialog'); child.setAttribute('aria-modal', 'true');
				child.setAttribute('aria-label', 'Add Local Scope');
				const title = this.element('h3', 'rb-settings-heading'); title.textContent = 'Add Local Scope';
				const label = this.element('label', 'rb-scopes-field');
				const caption = this.element('span', 'rb-scopes-caption'); caption.textContent = 'Name';
				const input = this.element('input', 'rb-scopes-input'); input.setAttribute('aria-label', 'Scope name');
				label.append(caption, input);
				const statusLine = this.element('div', 'rb-settings-status'); statusLine.setAttribute('role', 'status');
				const controls = this.element('div', 'rb-clone-actions');
				const cancelChild = this.element('button', 'rb-clone-button'); cancelChild.type = 'button'; cancelChild.textContent = 'Cancel';
				const confirm = this.element('button', 'rb-clone-button rb-clone-primary'); confirm.type = 'button'; confirm.textContent = 'OK';
				const close = () => { backdrop.remove(); closeFileScopeChildDialog = undefined; };
				closeFileScopeChildDialog = close;
				cancelChild.addEventListener('click', close);
				confirm.addEventListener('click', () => {
					const name = input.value.trim();
					if (!name || name.length > 80 || /[\x00-\x1f\x7f]/u.test(name) ||
						fileScopeDraft!.scopes.some(scope => scope.name.toLowerCase() === name.toLowerCase())) {
						statusLine.textContent = 'Enter a unique scope name of up to 80 characters.'; return;
					}
					let id: string;
					do { id = `scope:${Math.random().toString(36).slice(2, 14)}`; }
					while (fileScopeDraft!.scopes.some(scope => scope.id === id));
					fileScopeDraft!.scopes.push({ id, name, pattern: 'file:*.sql' });
					fileScopeDraft!.dirty = true; fileScopeSelectedId = id;
					close(); message = ''; renderPage(); updateFooter();
				});
				controls.append(cancelChild, confirm); child.append(title, label, statusLine, controls); backdrop.append(child); this.root.append(backdrop);
				backdrop.addEventListener('keydown', event => {
					if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
					else if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); confirm.click(); }
				});
				input.focus();
			}); list.append(add);
			if (!selected) {
				const empty = this.element('p', 'rb-scopes-help'); empty.textContent = 'Add a local scope to filter TODO items by file.';
				editor.append(empty); return;
			}
			const field = (labelText: string, value: string, save: (value: string) => void, multiline = false) => {
				const row = this.element('label', 'rb-scopes-field');
				const caption = this.element('span', 'rb-scopes-caption'); caption.textContent = labelText;
				const input = multiline ? this.element('textarea', 'rb-scopes-input rb-scopes-patterns')
					: this.element('input', 'rb-scopes-input');
				input.setAttribute('aria-label', labelText); input.value = value;
				input.addEventListener('input', () => { save(input.value); fileScopeDraft!.dirty = true; message = ''; updateFooter(); });
				row.append(caption, input); return row;
			};
			editor.append(field('Name', selected.name, value => { selected.name = value; }),
				field('Pattern', selected.pattern, value => { selected.pattern = value; }, true));
			const remove = this.element('button', 'rb-clone-button'); remove.type = 'button'; remove.textContent = 'Remove Scope';
			remove.addEventListener('click', () => {
				const index = fileScopeDraft!.scopes.findIndex(scope => scope.id === selected.id);
				if (index < 0) return;
				fileScopeDraft!.scopes.splice(index, 1); fileScopeDraft!.dirty = true;
				fileScopeSelectedId = fileScopeDraft!.scopes[Math.min(index, fileScopeDraft!.scopes.length - 1)]?.id;
				message = ''; renderPage(); updateFooter();
			}); editor.append(remove);
		};
		const renderQuickListsPage = () => {
			const heading = this.element('h3', 'rb-settings-heading'); heading.textContent = 'Appearance & Behavior › Quick Lists';
			content.append(heading);
			const note = this.element('p', 'rb-settings-note');
			note.textContent = 'Create an action popup here, then assign its shortcut in Keymap › Quick Lists. Changes take effect after Apply or OK.';
			content.append(note);
			const state = quickListDraft ?? this.quickLists;
			const clone = () => {
				if (!quickListDraft) quickListDraft = this.quickLists.map(list => ({ ...list,
					items: list.items.map(item => ({ ...item })) }));
				return quickListDraft;
			};
			if (!quickListSelectedId || !state.some(list => list.id === quickListSelectedId)) {
				quickListSelectedId = state[0]?.id; quickListSelectedItem = -1;
			}
			const selected = state.find(list => list.id === quickListSelectedId);
			const columns = this.element('div', 'rb-settings-quick-lists');
			const left = this.element('div', 'rb-settings-quick-list-names');
			left.setAttribute('role', 'listbox'); left.setAttribute('aria-label', 'Quick Lists');
			for (const list of state) {
				const row = this.element('button', 'rb-settings-quick-list-row'); row.type = 'button';
				row.textContent = list.name || '(unnamed)'; row.setAttribute('role', 'option');
				row.setAttribute('aria-selected', String(list.id === quickListSelectedId));
				row.addEventListener('click', () => { quickListSelectedId = list.id; quickListSelectedItem = -1; renderPage(); });
				left.append(row);
			}
			const listTools = this.element('div', 'rb-settings-quick-list-tools');
			const addList = this.element('button', 'rb-clone-button'); addList.type = 'button'; addList.textContent = 'Add Quick List';
			addList.setAttribute('aria-label', 'Add Quick List'); addList.disabled = state.length >= 32;
			addList.addEventListener('click', () => {
				const next = clone();
				let id: string;
				do { id = `ql-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; }
				while (next.some(list => list.id === id));
				let number = 1;
				while (next.some(list => list.name === `New Quick List ${number}`)) number++;
				next.push({ id, name: `New Quick List ${number}`, description: '', items: [] });
				quickListSelectedId = id; quickListSelectedItem = -1; message = ''; renderPage(); updateFooter();
			});
			const removeList = this.element('button', 'rb-clone-button'); removeList.type = 'button';
			removeList.textContent = 'Remove Quick List'; removeList.disabled = !selected;
			removeList.addEventListener('click', () => {
				if (!selected) return;
				const next = clone(); next.splice(next.findIndex(list => list.id === selected.id), 1);
				quickListSelectedId = next[0]?.id; quickListSelectedItem = -1;
				message = ''; renderPage(); updateFooter();
			});
			listTools.append(addList, removeList); left.append(listTools);
			left.addEventListener('keydown', event => {
				if (!event.altKey) return;
				if (event.key === 'Insert') { event.preventDefault(); addList.click(); }
				else if (event.key === 'Delete') { event.preventDefault(); removeList.click(); }
			});
			const right = this.element('div', 'rb-settings-quick-list-detail');
			if (selected) {
				const field = (labelText: string, value: string, save: (value: string) => void) => {
					const label = this.element('label', 'rb-settings-field');
					const name = this.element('span', 'rb-settings-field-name'); name.textContent = labelText;
					const input = this.element('input', 'rb-settings-input'); input.type = 'text'; input.value = value;
					input.setAttribute('aria-label', labelText);
					input.addEventListener('input', () => { save(input.value); message = ''; updateFooter(); });
					input.addEventListener('change', () => renderPage());
					label.append(name, input); right.append(label);
				};
				field('Display name', selected.name, value => { clone().find(list => list.id === selected.id)!.name = value; });
				field('Description', selected.description, value => { clone().find(list => list.id === selected.id)!.description = value; });
				const items = this.element('div', 'rb-settings-quick-list-items');
				items.setAttribute('role', 'listbox'); items.setAttribute('aria-label', 'Quick List actions');
				let number = 0;
				for (const [index, item] of selected.items.entries()) {
					const row = this.element('button', 'rb-settings-quick-list-row'); row.type = 'button';
					row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === quickListSelectedItem));
					row.textContent = item.separator ? '──────── Separator' :
						`${quickListActionNumber(number++)}  ${keymapActionLabel(item.command!)}`;
					row.addEventListener('click', () => { quickListSelectedItem = index; renderPage(); });
					items.append(row);
				}
				const tools = this.element('div', 'rb-settings-quick-list-tools');
				const addActions = this.element('button', 'rb-clone-button'); addActions.type = 'button';
				addActions.textContent = 'Add Actions…'; addActions.disabled = selected.items.length >= 36;
				addActions.addEventListener('click', () => {
					const chooserBackdrop = this.element('div', 'rb-clone-backdrop rb-quick-list-action-backdrop');
					const chooser = this.element('div', 'rb-clone-dialog rb-quick-list-action-dialog');
					chooser.setAttribute('role', 'dialog'); chooser.setAttribute('aria-modal', 'true');
					chooser.setAttribute('aria-label', 'Add Actions to Quick List');
					const title = this.element('h3', 'rb-settings-heading'); title.textContent = 'Add Actions to Quick List';
					const filter = this.element('input', 'rb-settings-input'); filter.type = 'search';
					filter.placeholder = 'Search actions'; filter.setAttribute('aria-label', 'Search actions');
					const choices = this.element('div', 'rb-settings-quick-list-catalog');
					const chosen = new Set<string>();
					const catalog = [...CommandsRegistry.getCommands().keys()]
						.filter(command => /^[A-Za-z0-9_.-]{1,180}$/.test(command) &&
							!command.startsWith(quickListCommandPrefix) && !command.startsWith('_'))
						.map(command => ({ command, label: keymapActionLabel(command) }))
						.sort((a, b) => a.label.localeCompare(b.label));
					const renderChoices = () => {
						choices.replaceChildren();
						const query = filter.value.trim().toLocaleLowerCase();
						for (const action of catalog.filter(row => !query ||
							(row.label + ' ' + row.command).toLocaleLowerCase().includes(query)).slice(0, 80)) {
							const row = this.element('button', 'rb-settings-quick-list-catalog-row'); row.type = 'button';
							row.textContent = action.label;
							row.setAttribute('aria-label', `Select ${action.command}`);
							row.setAttribute('aria-pressed', String(chosen.has(action.command)));
							row.addEventListener('click', () => { if (chosen.has(action.command)) chosen.delete(action.command);
								else chosen.add(action.command); row.setAttribute('aria-pressed', String(chosen.has(action.command)));
								add.disabled = !chosen.size; });
							choices.append(row);
						}
					};
					const controls = this.element('div', 'rb-clone-actions');
					const add = this.element('button', 'rb-clone-button rb-clone-primary'); add.type = 'button';
					add.textContent = 'Add'; add.disabled = true;
					const cancelChooser = this.element('button', 'rb-clone-button'); cancelChooser.type = 'button';
					cancelChooser.textContent = 'Cancel';
					const closeChooser = () => { chooserBackdrop.remove(); closeQuickListActionPicker = undefined; };
					closeQuickListActionPicker = closeChooser;
					cancelChooser.addEventListener('click', closeChooser);
					add.addEventListener('click', () => {
						if (!chosen.size) return;
						const list = clone().find(entry => entry.id === selected.id);
						if (!list) { closeChooser(); return; }
						const at = quickListSelectedItem < 0 ? list.items.length : quickListSelectedItem + 1;
						const actions = [...chosen].slice(0, 36 - list.items.length).map(command => ({ command }));
						list.items.splice(at, 0, ...actions); quickListSelectedItem = at + actions.length - 1;
						closeChooser(); message = ''; renderPage(); updateFooter();
					});
					filter.addEventListener('input', renderChoices);
					chooserBackdrop.addEventListener('keydown', event => {
						if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeChooser(); }
					});
					controls.append(cancelChooser, add); chooser.append(title, filter, choices, controls);
					chooserBackdrop.append(chooser); backdrop.append(chooserBackdrop); renderChoices(); filter.focus();
				});
				const addSeparator = this.element('button', 'rb-clone-button'); addSeparator.type = 'button';
				addSeparator.textContent = 'Add Separator'; addSeparator.disabled = selected.items.length >= 36;
				addSeparator.addEventListener('click', () => {
					const list = clone().find(entry => entry.id === selected.id)!;
					const at = quickListSelectedItem < 0 ? list.items.length : quickListSelectedItem + 1;
					list.items.splice(at, 0, { separator: true });
					quickListSelectedItem = at; message = ''; renderPage(); updateFooter();
				});
				const removeItem = this.element('button', 'rb-clone-button'); removeItem.type = 'button';
				removeItem.textContent = 'Remove Action'; removeItem.disabled = quickListSelectedItem < 0;
				removeItem.addEventListener('click', () => {
					const list = clone().find(entry => entry.id === selected.id)!;
					list.items.splice(quickListSelectedItem, 1); quickListSelectedItem = Math.min(quickListSelectedItem, list.items.length - 1);
					message = ''; renderPage(); updateFooter();
				});
				const move = (offset: number) => {
					const list = clone().find(entry => entry.id === selected.id)!;
					const index = quickListSelectedItem, next = index + offset;
					if (index < 0 || next < 0 || next >= list.items.length) return;
					[list.items[index], list.items[next]] = [list.items[next], list.items[index]];
					quickListSelectedItem = next; message = ''; renderPage(); updateFooter();
				};
				const up = this.element('button', 'rb-clone-button'); up.type = 'button'; up.textContent = 'Move Up';
				up.disabled = quickListSelectedItem <= 0; up.addEventListener('click', () => move(-1));
				const down = this.element('button', 'rb-clone-button'); down.type = 'button'; down.textContent = 'Move Down';
				down.disabled = quickListSelectedItem < 0 || quickListSelectedItem >= selected.items.length - 1;
				down.addEventListener('click', () => move(1));
				tools.append(addActions, addSeparator, removeItem, up, down);
				items.addEventListener('keydown', event => {
					if (!event.altKey) return;
					const action = event.key === 'Insert' ? addActions : event.key === 'Delete' ? removeItem :
						event.key.toLocaleLowerCase() === 'u' ? up : event.key.toLocaleLowerCase() === 'd' ? down : undefined;
					if (action) { event.preventDefault(); action.click(); }
				});
				right.append(items, tools);
			} else {
				const empty = this.element('p', 'rb-settings-note'); empty.textContent = 'Create a Quick List to choose actions.';
				right.append(empty);
			}
			columns.append(left, right); content.append(columns);
		};
		const keymapConflicts = (draft: KeybindingDraft): string[] => {
			const label = draft.key?.trim().toLocaleLowerCase();
			if (!label) return [];
			const existing = keybindings.getKeybindings().filter(item => item.command && item.command !== draft.item.command &&
				item.resolvedKeybinding?.getUserSettingsLabel()?.toLocaleLowerCase() === label)
				.map(item => item.command!);
			const staged = [...keybindingDrafts.values()].filter(other => other !== draft && other.item.command !== draft.item.command &&
				(other.kind === 'add' || other.kind === 'edit') && other.key?.trim().toLocaleLowerCase() === label)
				.map(other => other.item.command!);
			return [...new Set([...existing, ...staged])];
		};
		const keymapImportTarget = (entry: ImportedKeymapEntry): ResolvedKeybindingItem | undefined => {
			if (!CommandsRegistry.getCommand(entry.command)) return undefined;
			const defaults = keybindings.getKeybindings().filter(item => item.command === entry.command && item.isDefault &&
				item.resolvedKeybinding?.getUserSettingsLabel()?.toLocaleLowerCase() === entry.defaultKey);
			return defaults.length === 1 ? defaults[0] : undefined;
		};
		const keymapImportProblem = (entry: ImportedKeymapEntry): string | undefined => {
			if (!keymapImportTarget(entry)) return 'The matching Rocketbrain action is unavailable or ambiguous.';
			// Code OSS removes a user binding by command and context. Keep this import additive
			// only when no older user binding for the same action could be removed on rollback.
			if (keybindings.getKeybindings().some(item => item.command === entry.command && !item.isDefault)) {
				return 'This action already has a custom shortcut. Change it manually in Keymap.';
			}
			const resolved = keybindings.resolveUserBinding(entry.key);
			if (resolved.length !== 1 || resolved[0].getUserSettingsLabel()?.toLocaleLowerCase() !== entry.key) {
				return 'Rocketbrain cannot resolve this shortcut exactly.';
			}
			const collision = keybindings.getKeybindings().find(item => item.command && !item.command.startsWith('-') &&
				(item.resolvedKeybinding?.getUserSettingsLabel()?.toLocaleLowerCase() === entry.key ||
				 item.resolvedKeybinding?.getUserSettingsLabel()?.toLocaleLowerCase().startsWith(entry.key + ' ')));
			if (collision) return collision.command === entry.command ? 'Already bound to this action.' : `Also bound to ${collision.command}.`;
			const staged = [...keybindingDrafts.values()].find(draft => (draft.kind === 'add' || draft.kind === 'edit') &&
				(draft.key?.trim().toLocaleLowerCase() === entry.key || draft.key?.trim().toLocaleLowerCase().startsWith(entry.key + ' ')));
			if (staged) return `Pending shortcut for ${staged.item.command}.`;
			return undefined;
		};
		const cancelKeymapImport = () => {
			keymapImportSequence++;
			if (keymapImportPreview) void this.commands.executeCommand('rocketbrain.desktop.jetbrainsKeymap.cancel', keymapImportPreview.token);
			keymapImportPreview = undefined; keymapImportSelected.clear();
			message = ''; renderPage(); updateFooter();
		};
		const previewKeymapImport = async (command: string, sourceId?: string) => {
			const sequence = ++keymapImportSequence;
			message = 'Reading the selected keymap…'; updateFooter();
			try {
				const preview = await this.commands.executeCommand<ImportedKeymapPreview | undefined>(command, sourceId);
				if (closed || sequence !== keymapImportSequence) {
					if (preview) void this.commands.executeCommand('rocketbrain.desktop.jetbrainsKeymap.cancel', preview.token);
					return;
				}
				if (!preview) { message = ''; updateFooter(); return; }
				if (keymapImportPreview) void this.commands.executeCommand('rocketbrain.desktop.jetbrainsKeymap.cancel', keymapImportPreview.token);
				keymapImportPreview = preview; keymapImportSelected.clear(); message = '';
			} catch (error) {
				if (closed || sequence !== keymapImportSequence) return;
				message = `Keymap could not be inspected: ${String(error)}`;
			}
			if (!closed && selectedPage === 'keymap') renderPage();
			updateFooter();
		};
		const applyKeymapImport = async () => {
			const preview = keymapImportPreview;
			if (!preview || busy || !keymapImportSelected.size) return;
			if (keybindingDrafts.size) {
				message = 'Apply or cancel pending Keymap edits before importing.'; updateFooter(); return;
			}
			const selected = preview.entries.filter(entry => keymapImportSelected.has(entry.id));
			if (selected.length !== keymapImportSelected.size ||
				new Set(selected.map(entry => entry.key)).size !== selected.length ||
				new Set(selected.map(entry => entry.command)).size !== selected.length) {
				message = 'Select at most one new shortcut per action, without key conflicts.'; updateFooter(); return;
			}
			for (const entry of selected) {
				const problem = keymapImportProblem(entry);
				if (problem) { message = `${entry.label}: ${problem}`; updateFooter(); renderPage(); return; }
			}
			busy = true; message = 'Importing selected shortcuts…'; updateFooter();
			const attempted: { entry: ImportedKeymapEntry; target: ResolvedKeybindingItem }[] = [];
			try {
				await this.commands.executeCommand('rocketbrain.desktop.jetbrainsKeymap.validate', preview.token);
				for (const entry of selected) {
					const target = keymapImportTarget(entry);
					if (!target || keymapImportProblem(entry)) throw Error(`Shortcut changed after review: ${entry.label}.`);
					attempted.push({ entry, target });
					await keybindingEditing.addKeybinding(target, entry.key, target.when?.serialize());
				}
				void this.commands.executeCommand('rocketbrain.desktop.jetbrainsKeymap.cancel', preview.token);
				keymapImportPreview = undefined; keymapImportSelected.clear();
				message = `${selected.length} selected shortcuts imported. Existing shortcuts were preserved.`;
			} catch (error) {
				const rollbackFailures: string[] = [];
				for (const { entry, target } of attempted.reverse()) {
					const resolved = keybindings.resolveUserBinding(entry.key)[0];
					if (resolved?.getUserSettingsLabel()?.toLocaleLowerCase() !== entry.key) {
						rollbackFailures.push(entry.key); continue;
					}
					try {
						await keybindingEditing.removeKeybinding({ command: entry.command, isDefault: false,
							resolvedKeybinding: resolved, when: target.when, commandArgs: target.commandArgs,
							systemWide: false } as ResolvedKeybindingItem);
					} catch { rollbackFailures.push(entry.key); }
				}
				message = rollbackFailures.length
					? `Keymap import failed: ${String(error)}. Could not restore: ${rollbackFailures.join(', ')}.`
					: attempted.length
						? `Keymap import failed; attempted shortcuts were restored: ${String(error)}`
						: `Keymap import stopped without changing shortcuts: ${String(error)}`;
			}
			busy = false;
			if (!closed && selectedPage === 'keymap') renderPage();
			updateFooter();
		};
		const renderKeymapPage = () => {
			const heading = this.element('h3', 'rb-settings-heading'); heading.textContent = 'Keymap'; content.append(heading);
			const scheme = this.element('div', 'rb-settings-keymap-scheme');
			scheme.textContent = `Keymap: Windows${keybindings.customKeybindingsCount() ? ' (custom shortcuts)' : ''}`;
			content.append(scheme);
			const importPanel = this.element('div', 'rb-settings-keymap-import');
			const importButton = this.element('button', 'rb-clone-button'); importButton.type = 'button';
			importButton.textContent = 'Import JetBrains Keymap…'; importButton.disabled = busy;
			importButton.addEventListener('click', () => {
				message = 'Looking for IntelliJ IDEA and DataGrip keymaps…'; updateFooter();
				void this.commands.executeCommand<{ id: string; label: string; older: boolean }[]>(
					'rocketbrain.desktop.jetbrainsKeymap.sources').then(sources => {
						if (closed) return;
						keymapImportSources = Array.isArray(sources) ? sources : [];
						message = ''; if (selectedPage === 'keymap') renderPage(); updateFooter();
					}, error => { if (closed) return; message = `Keymaps could not be found: ${String(error)}`; updateFooter(); });
			});
			importPanel.append(importButton);
			if (keymapImportSources) {
				const note = this.element('p', 'rb-settings-note');
				note.textContent = keymapImportSources.length ? 'Choose a profile with one custom keymap, or an exported settings ZIP.'
					: 'No local IDEA or DataGrip profiles were found. An exported settings ZIP can still be reviewed.';
				importPanel.append(note);
				for (const source of keymapImportSources) {
					const button = this.element('button', 'rb-clone-button'); button.type = 'button';
					button.textContent = source.label + (source.older ? ' (older)' : ''); button.disabled = busy;
					button.addEventListener('click', () => void previewKeymapImport('rocketbrain.desktop.jetbrainsKeymap.previewProfile', source.id));
					importPanel.append(button);
				}
				const zip = this.element('button', 'rb-clone-button'); zip.type = 'button';
				zip.textContent = 'Choose Exported Settings ZIP…'; zip.disabled = busy;
				zip.addEventListener('click', () => void previewKeymapImport('rocketbrain.desktop.jetbrainsKeymap.chooseArchiveAndPreview'));
				importPanel.append(zip);
			}
			if (keymapImportPreview) {
				const preview = keymapImportPreview;
				const note = this.element('p', 'rb-settings-note');
				note.textContent = `${preview.source}: only explicit shortcuts for mapped actions can be added. Existing shortcuts stay in place. ${preview.skipped} unsupported shortcuts skipped.`;
				importPanel.append(note);
				for (const entry of preview.entries) {
					const problem = keymapImportProblem(entry);
					const row = this.element('button', 'rb-clone-button'); row.type = 'button';
					row.textContent = `${keymapImportSelected.has(entry.id) ? '☑' : '☐'} ${entry.label}: ${entry.key}${problem ? ` · ${problem}` : ''}`;
					row.setAttribute('aria-pressed', keymapImportSelected.has(entry.id) ? 'true' : 'false');
					row.disabled = busy || Boolean(problem);
					row.addEventListener('click', () => {
						if (keymapImportSelected.has(entry.id)) keymapImportSelected.delete(entry.id);
						else keymapImportSelected.add(entry.id);
						message = ''; renderPage(); updateFooter();
					});
					importPanel.append(row);
				}
				const importSelected = this.element('button', 'rb-clone-button rb-clone-primary'); importSelected.type = 'button';
				importSelected.textContent = 'Import Selected Shortcuts';
				importSelected.disabled = busy || !keymapImportSelected.size;
				importSelected.addEventListener('click', () => void applyKeymapImport());
				const cancelPreview = this.element('button', 'rb-clone-button'); cancelPreview.type = 'button';
				cancelPreview.textContent = 'Cancel Keymap Preview'; cancelPreview.disabled = busy;
				cancelPreview.addEventListener('click', cancelKeymapImport);
				importPanel.append(importSelected, cancelPreview);
			}
			content.append(importPanel);
			const filter = this.element('input', 'rb-settings-input rb-settings-keymap-search'); filter.type = 'search';
			filter.placeholder = 'Search actions and shortcuts'; filter.setAttribute('aria-label', filter.placeholder);
			filter.value = keymapSearch; content.append(filter);
			const rowsHost = this.element('div', 'rb-settings-keymap-list'); content.append(rowsHost);
			let keymapCaptureFocus: HTMLInputElement | undefined;
			const renderRows = () => {
				rowsHost.replaceChildren();
				keymapCaptureFocus = undefined;
				const rows: { id: string; item: ResolvedKeybindingItem; category: string; label: string; display: string }[] = [];
				const boundCommands = new Set<string>();
				keybindings.getKeybindings().forEach((item, index) => {
					if (!item.command || item.command.startsWith('-')) return;
					boundCommands.add(item.command);
					rows.push({ id: `binding:${index}:${item.command}`, item, category: keymapCategory(item.command),
						label: item.command, display: keymapActionLabel(item.command) });
				});
				for (const command of CommandsRegistry.getCommands().keys()) {
					if (boundCommands.has(command) || command.startsWith('-')) continue;
					const item = { command, resolvedKeybinding: undefined, when: undefined, isDefault: true } as unknown as ResolvedKeybindingItem;
					rows.push({ id: `unbound:${command}`, item, category: keymapCategory(command),
						label: command, display: keymapActionLabel(command) });
				}
				const term = keymapSearch.trim().toLocaleLowerCase();
				const visible = rows.filter(row => `${row.label} ${row.display} ${row.category} ${row.item.resolvedKeybinding?.getUserSettingsLabel() || ''}`
					.toLocaleLowerCase().includes(term));
				const count = this.element('p', 'rb-settings-note');
				rowsHost.append(count);
				let category = '';
				const displayed = keymapCategories.flatMap(group => visible.filter(row => row.category === group)
					.sort((a, b) => a.display.localeCompare(b.display)).slice(0, 40));
				count.textContent = `${visible.length} actions and bindings${displayed.length < visible.length ? ' · showing up to 40 per category; search to narrow' : ''}`;
				for (const row of displayed) {
					if (row.category !== category) {
						category = row.category;
						const group = this.element('h4', 'rb-settings-keymap-group'); group.textContent = category; rowsHost.append(group);
					}
					const item = this.element('div', 'rb-settings-keymap-row');
					const name = this.element('span', 'rb-settings-keymap-action'); name.textContent = row.display;
					if (row.display !== row.label) name.setAttribute('title', row.label);
					const currentKey = row.item.resolvedKeybinding?.getUserSettingsLabel() || 'No shortcut';
					const draft = keybindingDrafts.get(row.id);
					const key = this.element('span', 'rb-settings-keymap-key');
					key.textContent = draft?.kind === 'remove' ? 'Pending removal' : draft?.kind === 'reset' ? 'Pending reset'
						: draft?.key ? `${currentKey} → ${draft.key}` : currentKey;
					item.append(name, key);
					const stage = (kind: KeybindingDraft['kind']) => {
						if (kind === 'remove' || kind === 'reset') {
							keybindingDrafts.set(row.id, { kind, item: row.item }); expandedKeymapRow = undefined;
						} else {
							keybindingDrafts.set(row.id, { kind, item: row.item,
								key: kind === 'edit' ? row.item.resolvedKeybinding?.getUserSettingsLabel() || '' : '',
								when: row.item.when?.serialize() }); expandedKeymapRow = row.id;
						}
						message = ''; updateFooter(); renderRows(); keymapCaptureFocus?.focus();
					};
					const add = this.element('button', 'rb-clone-button'); add.type = 'button'; add.textContent = 'Add Shortcut';
					add.setAttribute('aria-label', `Add Shortcut: ${row.label}`); add.addEventListener('click', () => stage('add'));
					item.append(add);
					if (row.item.resolvedKeybinding) {
						const edit = this.element('button', 'rb-clone-button'); edit.type = 'button'; edit.textContent = 'Change';
						edit.setAttribute('aria-label', `Change Shortcut: ${row.label}`); edit.addEventListener('click', () => stage('edit'));
						const remove = this.element('button', 'rb-clone-button'); remove.type = 'button'; remove.textContent = 'Remove';
						remove.setAttribute('aria-label', `Remove Shortcut: ${row.label}`); remove.addEventListener('click', () => stage('remove'));
						item.append(edit, remove);
						if (!row.item.isDefault) {
							const reset = this.element('button', 'rb-clone-button'); reset.type = 'button'; reset.textContent = 'Reset';
							reset.setAttribute('aria-label', `Reset Shortcut: ${row.label}`); reset.addEventListener('click', () => stage('reset'));
							item.append(reset);
						}
					}
					if (draft && (draft.kind === 'remove' || draft.kind === 'reset')) {
						const undo = this.element('button', 'rb-clone-button'); undo.type = 'button'; undo.textContent = 'Undo Change';
						undo.setAttribute('aria-label', `Undo Shortcut Change: ${row.label}`);
						undo.addEventListener('click', () => { keybindingDrafts.delete(row.id); updateFooter(); renderRows(); });
						item.append(undo);
					}
					rowsHost.append(item);
					if (draft && expandedKeymapRow === row.id && (draft.kind === 'add' || draft.kind === 'edit')) {
						const editor = this.element('div', 'rb-settings-keymap-editor');
						const input = this.element('input', 'rb-settings-input'); input.type = 'text'; input.value = draft.key || '';
						input.setAttribute('aria-label', `Shortcut for ${row.label}`); input.placeholder = 'Press a shortcut or type one';
						keymapCaptureFocus = input;
						const updateKey = (value: string) => { draft.key = value; draft.conflictReviewed = false; message = ''; updateFooter(); renderRows(); keymapCaptureFocus?.focus(); };
						input.addEventListener('input', () => updateKey(input.value));
						input.addEventListener('keydown', event => {
							if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
							event.preventDefault(); event.stopPropagation();
							const keyName = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
								' ': 'space' } as Record<string, string>)[event.key] || event.key.toLocaleLowerCase();
							updateKey(`${event.ctrlKey ? 'ctrl+' : ''}${event.altKey ? 'alt+' : ''}${event.shiftKey ? 'shift+' : ''}${event.metaKey ? 'meta+' : ''}${keyName}`);
						});
						editor.append(input);
						const conflicts = keymapConflicts(draft);
						if (conflicts.length) {
							const warning = this.element('p', 'rb-settings-note'); warning.textContent = `Also bound to: ${conflicts.join(', ')}`;
							const review = this.element('label', 'rb-settings-keymap-review');
							const checkbox = this.element('input', ''); checkbox.type = 'checkbox'; checkbox.checked = Boolean(draft.conflictReviewed);
							checkbox.setAttribute('aria-label', `Keep conflicting shortcut for ${row.label}`);
							checkbox.addEventListener('change', () => { draft.conflictReviewed = checkbox.checked; updateFooter(); });
							const caption = this.element('span', ''); caption.textContent = 'Keep both bindings'; review.append(checkbox, caption);
							editor.append(warning, review);
						}
						const discard = this.element('button', 'rb-clone-button'); discard.type = 'button'; discard.textContent = 'Discard Change';
						discard.addEventListener('click', () => { keybindingDrafts.delete(row.id); expandedKeymapRow = undefined; updateFooter(); renderRows(); });
						editor.append(discard); rowsHost.append(editor);
					}
				}
			};
			filter.addEventListener('input', () => { keymapSearch = filter.value; renderRows(); });
			renderRows();
		};
		const renderMainMenuPage = () => {
			const note = this.element('p', 'rb-settings-note');
			note.textContent = 'Registered Main Menu actions can be added, moved, removed, or given an icon.';
			content.append(note);
			const tree = this.element('div', 'rb-settings-menu-tree'); tree.setAttribute('role', 'tree');
			for (const section of mainMenuSections()) {
				const button = this.element('button', 'rb-clone-button'); button.type = 'button';
				button.textContent = section.label;
				button.setAttribute('role', 'treeitem'); button.setAttribute('aria-selected', String(mainMenuSection === section.key));
				button.addEventListener('click', () => { mainMenuSection = section.key; mainMenuIndex = -1; renderPage(); });
				tree.append(button);
			}
			content.append(tree);
			const state = mainMenuDraft ?? this.mainMenuState;
			const rows = mainMenuRows(mainMenuSection, state);
			const catalog = mainMenuCatalog();
			const list = this.element('div', 'rb-settings-toolbar-list'); list.setAttribute('role', 'listbox');
			list.setAttribute('aria-label', `${mainMenuSection} menu actions`);
			for (const [index, key] of rows.entries()) {
				const row = this.element('button', 'rb-settings-toolbar-row'); row.type = 'button';
				const savedTitle = state[mainMenuSection]?.titles?.[key];
				row.textContent = key.startsWith(menuSeparatorPrefix) ? '──────── Separator'
					: savedTitle && cachedMainMenuTitles?.get(key)?.has(savedTitle) ? savedTitle : menuItemTitle(catalog.get(key)!);
				const icon = state[mainMenuSection]?.icons?.[key];
				if (icon && key.startsWith('command:')) {
					const preview = this.element('span', `codicon codicon-${icon}`); preview.setAttribute('aria-hidden', 'true');
					row.prepend(preview);
				}
				row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(mainMenuIndex === index));
				row.addEventListener('click', () => { mainMenuIndex = index; renderPage(); }); list.append(row);
			}
			content.append(list);
			const clone = (): MainMenuState => {
				const next: MainMenuState = {};
				for (const [key, value] of Object.entries(state)) if (value) next[key] = {
					order: [...value.order], hidden: [...value.hidden], icons: { ...value.icons }, titles: { ...value.titles },
				};
				const previous = next[mainMenuSection];
				next[mainMenuSection] = { order: [...rows,
					...(previous?.order ?? []).filter(key => !rows.includes(key))],
					hidden: previous?.hidden ?? [], icons: previous?.icons ?? {}, titles: previous?.titles ?? {} };
				return next;
			};
			const stage = (next: MainMenuState) => {
				mainMenuDraft = this.normalizeMainMenuState(next); message = ''; renderPage(); updateFooter();
			};
			const controls = this.element('div', 'rb-settings-toolbar-controls');
			const control = (label: string, enabled: boolean, onClick: () => void) => {
				const button = this.element('button', 'rb-clone-button'); button.type = 'button'; button.textContent = label;
				button.disabled = !enabled || busy; button.addEventListener('click', onClick); controls.append(button);
			};
			const popup = (title: string) => {
				const panel = this.element('div', 'rb-settings-toolbar-popup'); panel.setAttribute('role', 'dialog');
				panel.setAttribute('aria-label', title);
				const caption = this.element('h4', ''); caption.textContent = title; panel.append(caption);
				content.append(panel); return panel;
			};
			control('Add…', true, () => {
				const panel = popup('Add Action');
				panel.classList.add('rb-settings-menu-add-popup');
				const search = this.element('input', 'rb-settings-input'); search.type = 'search';
				search.setAttribute('aria-label', 'Search menu actions'); search.placeholder = 'Search actions'; panel.append(search);
				const chooser = this.element('div', 'rb-settings-menu-add-grid'); panel.append(chooser);
				const categories = this.element('div', 'rb-settings-menu-add-tree'); categories.setAttribute('role', 'tree');
				categories.setAttribute('aria-label', 'Action categories'); chooser.append(categories);
				const actionList = this.element('div', 'rb-settings-menu-add-actions'); actionList.setAttribute('role', 'listbox');
				actionList.setAttribute('aria-label', 'Available menu actions'); chooser.append(actionList);
				const sources = mainMenuSections().flatMap(section => defaultDesktopMenuItems(section.menu)
					.filter((item): item is Extract<DesktopMenuItem, { command: { id: string } }> => 'command' in item)
					.map(item => ({ key: menuItemKey(item), item, section }))
					.filter(source => !rows.includes(source.key)));
				let selectedCategory = '';
				const renderChoices = () => {
					const query = search.value.trim().toLocaleLowerCase();
					const visible = sources.filter(source => !selectedCategory || query || source.section.key === selectedCategory)
						.filter(source => !query || `${menuItemTitle(source.item)} ${source.section.label} ${source.item.command.id}`
							.toLocaleLowerCase().includes(query));
					const categoryRows: HTMLElement[] = [];
					for (const category of [{ key: '', label: 'All Actions' }, ...mainMenuSections()
						.filter(section => sources.some(source => source.section.key === section.key))]) {
						const button = this.element('button', 'rb-settings-toolbar-choice'); button.type = 'button';
						button.textContent = category.label; button.setAttribute('role', 'treeitem');
						button.setAttribute('aria-selected', String(selectedCategory === category.key));
						button.addEventListener('click', () => { selectedCategory = category.key; search.value = ''; renderChoices(); });
						categoryRows.push(button);
					}
					categories.replaceChildren(...categoryRows);
					const seen = new Set<string>();
					const choiceRows: HTMLElement[] = [];
					for (const source of visible.sort((a, b) => menuItemTitle(a.item).localeCompare(menuItemTitle(b.item)) ||
						a.section.label.localeCompare(b.section.label))) {
						if (seen.has(source.key)) continue;
						seen.add(source.key);
						const button = this.element('button', 'rb-settings-toolbar-choice'); button.type = 'button';
						button.textContent = menuItemTitle(source.item); button.setAttribute('role', 'option');
						button.setAttribute('title', source.section.label);
						button.addEventListener('click', () => {
							const next = clone(); const override = next[mainMenuSection]!;
							const at = mainMenuIndex < 0 ? rows.length : mainMenuIndex + 1;
							override.order.splice(at, 0, source.key);
							override.hidden = override.hidden.filter(hidden => hidden !== source.key);
							override.titles[source.key] = menuItemTitle(source.item);
							mainMenuIndex = at; stage(next);
						}); choiceRows.push(button);
					}
					if (!choiceRows.length) {
						const empty = this.element('div', 'rb-settings-toolbar-catalog-empty');
						empty.textContent = 'No matching actions'; choiceRows.push(empty);
					}
					actionList.replaceChildren(...choiceRows);
				};
				search.addEventListener('input', renderChoices); renderChoices();
				const separator = this.element('button', 'rb-settings-toolbar-choice'); separator.type = 'button';
				separator.textContent = 'Separator'; separator.addEventListener('click', () => {
					const next = clone(); const at = mainMenuIndex < 0 ? rows.length : mainMenuIndex + 1;
					let sequence = 1; while (rows.includes(`${menuSeparatorPrefix}${sequence}`)) sequence++;
					next[mainMenuSection]!.order.splice(at, 0, `${menuSeparatorPrefix}${sequence}`);
					mainMenuIndex = at; stage(next);
				}); panel.append(separator);
				const dismiss = this.element('button', 'rb-clone-button'); dismiss.type = 'button';
				dismiss.textContent = 'Cancel'; dismiss.addEventListener('click', () => panel.remove()); panel.append(dismiss);
			});
			control('Remove', mainMenuIndex >= 0 && mainMenuIndex < rows.length, () => {
				const next = clone(); const override = next[mainMenuSection]!;
				const [removed] = override.order.splice(mainMenuIndex, 1);
				if (!removed.startsWith(menuSeparatorPrefix)) {
					override.hidden.push(removed); delete override.icons[removed]; delete override.titles[removed];
				}
				mainMenuIndex = Math.min(mainMenuIndex, override.order.length - 1); stage(next);
			});
			control('Move Up', mainMenuIndex > 0, () => {
				const next = clone(); const order = next[mainMenuSection]!.order;
				[order[mainMenuIndex - 1], order[mainMenuIndex]] = [order[mainMenuIndex], order[mainMenuIndex - 1]];
				mainMenuIndex--; stage(next);
			});
			control('Move Down', mainMenuIndex >= 0 && mainMenuIndex < rows.length - 1, () => {
				const next = clone(); const order = next[mainMenuSection]!.order;
				[order[mainMenuIndex + 1], order[mainMenuIndex]] = [order[mainMenuIndex], order[mainMenuIndex + 1]];
				mainMenuIndex++; stage(next);
			});
			control('Edit Icon…', mainMenuIndex >= 0 && mainMenuIndex < rows.length &&
				rows[mainMenuIndex].startsWith('command:') && catalog.has(rows[mainMenuIndex]), () => {
				const panel = popup('Choose Action Icon');
				const key = rows[mainMenuIndex];
				const select = this.element('select', 'rb-clone-select'); select.setAttribute('aria-label', 'Menu action icon');
				for (const icon of toolbarIconChoices) {
					const option = this.element('option', ''); option.value = icon; option.textContent = icon; select.append(option);
				}
				const original = catalog.get(key);
				const sourceIcon = original && 'command' in original && original.command.icon &&
					'id' in original.command.icon ? original.command.icon.id : undefined;
				select.value = state[mainMenuSection]?.icons?.[key] ||
					(sourceIcon && toolbarIconChoices.includes(sourceIcon) ? sourceIcon : 'tools'); panel.append(select);
				const use = this.element('button', 'rb-clone-button'); use.type = 'button'; use.textContent = 'Use Icon';
				use.addEventListener('click', () => { const next = clone(); next[mainMenuSection]!.icons[key] = select.value; stage(next); });
				const reset = this.element('button', 'rb-clone-button'); reset.type = 'button'; reset.textContent = 'Use Default Icon';
				reset.addEventListener('click', () => { const next = clone(); delete next[mainMenuSection]!.icons[key]; stage(next); });
				const dismiss = this.element('button', 'rb-clone-button'); dismiss.type = 'button';
				dismiss.textContent = 'Cancel'; dismiss.addEventListener('click', () => panel.remove());
				panel.append(use, reset, dismiss);
			});
			control('Restore Actions…', true, () => {
				const panel = popup('Restore Actions');
				const selected = this.element('button', 'rb-settings-toolbar-choice'); selected.type = 'button';
				selected.textContent = 'Restore Selected Menu'; selected.addEventListener('click', () => {
					const next = clone(); delete next[mainMenuSection]; mainMenuIndex = -1; stage(next);
				});
				const all = this.element('button', 'rb-settings-toolbar-choice'); all.type = 'button';
				all.textContent = 'Restore All Menus'; all.addEventListener('click', () => {
					mainMenuIndex = -1; stage({});
				});
				const dismiss = this.element('button', 'rb-clone-button'); dismiss.type = 'button';
				dismiss.textContent = 'Cancel'; dismiss.addEventListener('click', () => panel.remove());
				panel.append(selected, all, dismiss);
			});
			content.append(controls);
		};
		const renderToolbarPage = () => {
			const heading = this.element('h3', 'rb-settings-heading');
			heading.textContent = 'Appearance & Behavior › Menus and Toolbars'; content.append(heading);
			const note = this.element('p', 'rb-settings-note');
			note.textContent = 'Select Main Menu or Main Toolbar to edit its actions.'; content.append(note);
			const categoryBar = this.element('div', 'rb-settings-toolbar-sections');
			for (const [kind, label] of [['menu', 'Main Menu'], ['toolbar', 'Main Toolbar']] as const) {
				const button = this.element('button', 'rb-clone-button'); button.type = 'button'; button.textContent = label;
				button.setAttribute('aria-pressed', String(customizationKind === kind));
				button.addEventListener('click', () => { customizationKind = kind; renderPage(); }); categoryBar.append(button);
			}
			content.append(categoryBar);
			if (customizationKind === 'menu') { renderMainMenuPage(); return; }
			const sectionBar = this.element('div', 'rb-settings-toolbar-sections');
			for (const [id, label] of [['java', 'Java Main Toolbar'], ['database', 'Database Main Toolbar'],
				['common', 'Common Main Toolbar']] as const) {
				const button = this.element('button', 'rb-clone-button'); button.type = 'button'; button.textContent = label;
				button.setAttribute('aria-pressed', String(toolbarSection === id));
				button.addEventListener('click', () => { toolbarSection = id; toolbarIndex = -1; renderPage(); });
				sectionBar.append(button);
			}
			content.append(sectionBar);
			const state = toolbarDraft ?? this.toolbarState;
			const items = state[toolbarSection];
			const list = this.element('div', 'rb-settings-toolbar-list');
			list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', `${toolbarSection} toolbar actions`);
			for (const [index, label] of items.entries()) {
				const row = this.element('button', 'rb-settings-toolbar-row'); row.type = 'button';
				row.textContent = label === toolbarSeparator ? '──────── Separator' : label;
				row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(toolbarIndex === index));
				row.addEventListener('click', () => { toolbarIndex = index; renderPage(); });
				list.append(row);
			}
			content.append(list);
			const stage = (next: ToolbarState) => {
				toolbarDraft = this.normalizeToolbarState(next); message = ''; renderPage(); updateFooter();
			};
			const clone = (): ToolbarState => ({ java: [...state.java], database: [...state.database],
				common: [...state.common], icons: { ...state.icons } });
			const controls = this.element('div', 'rb-settings-toolbar-controls');
			const control = (label: string, enabled: boolean, onClick: () => void) => {
				const button = this.element('button', 'rb-clone-button'); button.type = 'button'; button.textContent = label;
				button.disabled = !enabled || busy; button.addEventListener('click', onClick); controls.append(button);
			};
			const popup = (title: string) => {
				const panel = this.element('div', 'rb-settings-toolbar-popup'); panel.setAttribute('role', 'dialog');
				panel.setAttribute('aria-label', title);
				const caption = this.element('h4', ''); caption.textContent = title; panel.append(caption);
				content.append(panel); return panel;
			};
			control('Add…', true, () => {
				const panel = popup('Add Action');
				const search = this.element('input', 'rb-settings-input'); search.type = 'search';
				search.setAttribute('aria-label', 'Search toolbar actions');
				search.placeholder = 'Search actions'; panel.append(search);
				const catalog = this.element('div', 'rb-settings-toolbar-catalog'); panel.append(catalog);
				const choices = this.toolbarActions(toolbarSection).filter(action => !items.includes(action.label));
				const renderCatalog = () => {
					const query = search.value.trim().toLocaleLowerCase();
					const rows: HTMLElement[] = [];
					let category = '';
					for (const action of choices.filter(action => !query ||
						`${action.label} ${action.category ?? ''}`.toLocaleLowerCase().includes(query))
						.sort((a, b) => (a.category ?? 'Main').localeCompare(b.category ?? 'Main') || a.label.localeCompare(b.label))) {
						const group = action.category ?? (toolbarSection === 'common' ? 'Common' : 'Main');
						if (category !== group) {
							category = group; const heading = this.element('div', 'rb-settings-toolbar-catalog-heading');
							heading.textContent = group; rows.push(heading);
						}
						const button = this.element('button', 'rb-settings-toolbar-choice'); button.type = 'button';
						button.textContent = action.label;
						button.addEventListener('click', () => {
							const next = clone(); const at = toolbarIndex < 0 ? items.length : toolbarIndex + 1;
							next[toolbarSection].splice(at, 0, action.label); toolbarIndex = at; stage(next);
						}); rows.push(button);
					}
					if (!rows.length) {
						const empty = this.element('div', 'rb-settings-toolbar-catalog-empty');
						empty.textContent = 'No matching actions'; rows.push(empty);
					}
					catalog.replaceChildren(...rows);
				};
				search.addEventListener('input', renderCatalog); renderCatalog();
				const separator = this.element('button', 'rb-settings-toolbar-choice'); separator.type = 'button';
				separator.textContent = 'Separator'; separator.addEventListener('click', () => {
					const next = clone(); const at = toolbarIndex < 0 ? items.length : toolbarIndex + 1;
					next[toolbarSection].splice(at, 0, toolbarSeparator); toolbarIndex = at; stage(next);
				}); panel.append(separator);
				const dismiss = this.element('button', 'rb-clone-button'); dismiss.type = 'button';
				dismiss.textContent = 'Cancel'; dismiss.addEventListener('click', () => panel.remove()); panel.append(dismiss);
			});
			control('Remove', toolbarIndex >= 0 && toolbarIndex < items.length, () => {
				const next = clone(); const [removed] = next[toolbarSection].splice(toolbarIndex, 1);
				if (removed !== toolbarSeparator) delete next.icons[`${toolbarSection}:${removed}`];
				toolbarIndex = Math.min(toolbarIndex, next[toolbarSection].length - 1); stage(next);
			});
			control('Edit Icon…', toolbarIndex >= 0 && toolbarIndex < items.length && items[toolbarIndex] !== toolbarSeparator, () => {
				const panel = popup('Choose Action Icon');
				const label = items[toolbarIndex]; const action = this.toolbarActions(toolbarSection).find(item => item.label === label)!;
				const select = this.element('select', 'rb-clone-select'); select.setAttribute('aria-label', 'Action icon');
				for (const icon of toolbarIconChoices) {
					const option = this.element('option', ''); option.value = icon; option.textContent = icon; select.append(option);
				}
				select.value = state.icons[`${toolbarSection}:${label}`] || action.icon; panel.append(select);
				const save = this.element('button', 'rb-clone-button'); save.type = 'button'; save.textContent = 'Use Icon';
				save.addEventListener('click', () => { const next = clone(); next.icons[`${toolbarSection}:${label}`] = select.value; stage(next); });
				const dismiss = this.element('button', 'rb-clone-button'); dismiss.type = 'button';
				dismiss.textContent = 'Cancel'; dismiss.addEventListener('click', () => panel.remove()); panel.append(save, dismiss);
			});
			control('Move Up', toolbarIndex > 0, () => {
				const next = clone(); const rows = next[toolbarSection];
				[rows[toolbarIndex - 1], rows[toolbarIndex]] = [rows[toolbarIndex], rows[toolbarIndex - 1]];
				toolbarIndex--; stage(next);
			});
			control('Move Down', toolbarIndex >= 0 && toolbarIndex < items.length - 1, () => {
				const next = clone(); const rows = next[toolbarSection];
				[rows[toolbarIndex + 1], rows[toolbarIndex]] = [rows[toolbarIndex], rows[toolbarIndex + 1]];
				toolbarIndex++; stage(next);
			});
			control('Restore Actions…', true, () => {
				const panel = popup('Restore Actions');
				const section = this.element('button', 'rb-settings-toolbar-choice'); section.type = 'button';
				section.textContent = 'Restore Selected Toolbar'; section.addEventListener('click', () => {
					const next = clone(); next[toolbarSection] = [...toolbarDefaultLabels[toolbarSection]];
					for (const key of Object.keys(next.icons)) if (key.startsWith(`${toolbarSection}:`)) delete next.icons[key];
					toolbarIndex = -1; stage(next);
				});
				const all = this.element('button', 'rb-settings-toolbar-choice'); all.type = 'button';
				all.textContent = 'Restore All Toolbars'; all.addEventListener('click', () => {
					toolbarIndex = -1; stage(defaultToolbarState());
				});
				const dismiss = this.element('button', 'rb-clone-button'); dismiss.type = 'button';
				dismiss.textContent = 'Cancel'; dismiss.addEventListener('click', () => panel.remove());
				panel.append(section, all, dismiss);
			});
			content.append(controls);
		};
		const renderIdeaDirectoryMappingsPage = async () => {
			const heading = this.element('h3', 'rb-settings-heading');
			heading.textContent = 'Version Control › Directory Mappings';
			content.append(heading);
			let snapshot: { status?: string; projectRoot?: string | null; gitAvailable?: boolean;
				mappings?: IdeaMapping[]; ignoredRoots?: string[]; unregisteredRoots?: string[] };
			try {
				snapshot = await this.commands.executeCommand<typeof snapshot>('rocketbrain.idea.vcs.directoryMappings');
				if (closed || selectedPage !== 'version-control') return;
				if (snapshot?.status !== 'listed') throw new Error('Directory mappings could not be loaded.');
			} catch (error) {
				if (closed || selectedPage !== 'version-control') return;
				const note = this.element('p', 'rb-settings-note');
				note.textContent = error instanceof Error ? error.message : String(error);
				content.append(note); return;
			}
			const state: IdeaMappingDraft = ideaMappingDraft || {
				mappings: (snapshot.mappings || []).map(row => ({ ...row })),
				ignoredRoots: [...(snapshot.ignoredRoots || [])]
			};
			if (!state.mappings.length && snapshot.projectRoot) {
				state.mappings.push({ directory: snapshot.projectRoot, vcs: 'None' });
			}
			const stage = (next: IdeaMappingDraft) => {
				ideaMappingDraft = next; message = ''; renderPage(); updateFooter();
			};
			const clone = (): IdeaMappingDraft => ({
				mappings: state.mappings.map(row => ({ directory: row.directory, vcs: row.vcs })),
				ignoredRoots: [...state.ignoredRoots]
			});
			const table = this.element('div', 'rb-directory-mappings');
			const header = this.element('div', 'rb-directory-mapping-row');
			const directoryHeader = this.element('strong', 'rb-directory-mapping-path');
			directoryHeader.textContent = 'Directory';
			const vcsHeader = this.element('strong', 'rb-directory-mapping-vcs'); vcsHeader.textContent = 'VCS';
			header.append(directoryHeader, vcsHeader); table.append(header);
			for (const [index, mapping] of state.mappings.entries()) {
				const row = this.element('button', 'rb-directory-mapping-row rb-settings-toolbar-choice');
				row.type = 'button'; row.setAttribute('aria-label', `Mapping ${mapping.directory}`);
				row.setAttribute('aria-selected', String(index === ideaMappingSelection));
				const directory = this.element('span', 'rb-directory-mapping-path'); directory.textContent = mapping.directory;
				const vcs = this.element('span', 'rb-directory-mapping-vcs');
				vcs.textContent = mapping.vcs + (mapping.valid === false ? ' · invalid root' : '');
				row.append(directory, vcs);
				row.addEventListener('click', () => { ideaMappingSelection = index; renderPage(); });
				table.append(row);
			}
			content.append(table);
			const controls = this.element('div', 'rb-settings-toolbar-controls');
			const button = (label: string, enabled: boolean, action: () => void) => {
				const item = this.element('button', 'rb-clone-button'); item.type = 'button'; item.textContent = label;
				item.disabled = !enabled || busy; item.addEventListener('click', action); controls.append(item);
			};
			const edit = (index: number) => {
				const current = state.mappings[index];
				const panel = this.element('div', 'rb-settings-toolbar-popup'); panel.setAttribute('role', 'dialog');
				panel.setAttribute('aria-label', current ? 'Edit VCS Directory Mapping' : 'Add VCS Directory Mapping');
				const title = this.element('h4', '');
				title.textContent = current ? 'Edit VCS Directory Mapping' : 'Add VCS Directory Mapping';
				const directory = this.element('input', 'rb-settings-input'); directory.type = 'text';
				directory.value = current?.directory || snapshot.projectRoot || '';
				directory.setAttribute('aria-label', 'Directory');
				const browse = this.element('button', 'rb-clone-button'); browse.type = 'button'; browse.textContent = 'Browse…';
				browse.addEventListener('click', async () => {
					const picked = await fileDialog.showOpenDialog({ title: 'Select VCS directory',
						canSelectFiles: false, canSelectFolders: true, canSelectMany: false, availableFileSystems: ['file'] });
					if (picked?.[0]?.fsPath) directory.value = picked[0].fsPath;
				});
				const vcs = this.element('select', 'rb-clone-select'); vcs.setAttribute('aria-label', 'VCS');
				for (const value of ['Git', 'None']) {
					const option = this.element('option', ''); option.value = value; option.textContent = value;
					if (value === 'Git' && !snapshot.gitAvailable) option.disabled = true;
					vcs.append(option);
				}
				vcs.value = current?.vcs || (snapshot.gitAvailable ? 'Git' : 'None');
				const save = this.element('button', 'rb-clone-button rb-clone-primary');
				save.type = 'button'; save.textContent = 'OK';
				save.addEventListener('click', () => {
					if (!directory.value.trim()) { message = 'Choose a directory.'; updateFooter(); return; }
					const next = clone(); const mapping: IdeaMapping = { directory: directory.value.trim(), vcs: vcs.value as 'Git' | 'None' };
					if (current) next.mappings[index] = mapping; else next.mappings.push(mapping);
					stage(next);
				});
				const dismiss = this.element('button', 'rb-clone-button'); dismiss.type = 'button';
				dismiss.textContent = 'Cancel'; dismiss.addEventListener('click', () => panel.remove());
				panel.append(title, directory, browse, vcs, save, dismiss); content.append(panel); directory.focus();
			};
			button('Add…', Boolean(snapshot.projectRoot), () => edit(-1));
			button('Edit…', ideaMappingSelection >= 0 && ideaMappingSelection < state.mappings.length,
				() => edit(ideaMappingSelection));
			button('Remove', ideaMappingSelection >= 0 && ideaMappingSelection < state.mappings.length, () => {
				const next = clone(); next.mappings.splice(ideaMappingSelection, 1); ideaMappingSelection = -1; stage(next);
			});
			content.append(controls);
			const support = this.element('p', 'rb-settings-note');
			support.textContent = 'Git is the available VCS. Other version control systems are not supported yet.';
			content.append(support);
			const unregistered = (snapshot.unregisteredRoots || []).filter(root =>
				!state.ignoredRoots.includes(root) && !state.mappings.some(row => row.vcs === 'Git' && row.directory === root));
			if (unregistered.length) {
				const subtitle = this.element('h4', 'rb-settings-heading'); subtitle.textContent = 'Unregistered roots';
				content.append(subtitle);
				for (const root of unregistered) {
					const row = this.element('div', 'rb-directory-mapping-row');
					const path = this.element('span', 'rb-directory-mapping-path'); path.textContent = root;
					const add = this.element('button', 'rb-clone-button'); add.type = 'button'; add.textContent = 'Add roots';
					add.disabled = !snapshot.gitAvailable;
					add.addEventListener('click', () => {
						const next = clone(); const existing = next.mappings.find(item => item.directory === root);
						if (existing) existing.vcs = 'Git'; else next.mappings.push({ directory: root, vcs: 'Git' });
						stage(next);
					});
					const ignore = this.element('button', 'rb-clone-button'); ignore.type = 'button'; ignore.textContent = 'Ignore';
					ignore.addEventListener('click', () => { const next = clone(); next.ignoredRoots.push(root); stage(next); });
					row.append(path, add, ignore); content.append(row);
				}
			}
			if (state.ignoredRoots.length) {
				const subtitle = this.element('h4', 'rb-settings-heading'); subtitle.textContent = 'Ignored roots';
				content.append(subtitle);
				for (const root of state.ignoredRoots) {
					const row = this.element('div', 'rb-directory-mapping-row');
					const path = this.element('span', 'rb-directory-mapping-path'); path.textContent = root;
					const restore = this.element('button', 'rb-clone-button'); restore.type = 'button';
					restore.textContent = 'Unignore';
					restore.addEventListener('click', () => {
						const next = clone(); next.ignoredRoots = next.ignoredRoots.filter(item => item !== root); stage(next);
					});
					row.append(path, restore); content.append(row);
				}
			}
		};
		const renderDirectoryMappingsPage = async () => {
			const generation = ++databaseMappingRenderGeneration;
			const heading = this.element('h3', 'rb-settings-heading');
			heading.textContent = 'Version Control › Directory Mappings';
			const table = this.element('div', 'rb-directory-mappings');
			content.append(heading, table);
			try {
				const result = await this.commands.executeCommand<{
					status?: string; gitAvailable?: boolean; revision?: string; ignoredRoots?: string[];
					unregisteredRoots?: string[];
					mappings?: { path: string; directory?: string; vcs: string; detected?: boolean;
						configured?: boolean; configuredVcs?: 'Git' | 'None' }[]
				}>('rocketbrain.db.project.directoryMappings');
				if (closed || selectedPage !== 'version-control' || generation !== databaseMappingRenderGeneration) return;
				if (result?.status !== 'listed') throw new Error('Directory mappings could not be loaded.');
				const available = result.mappings || [];
				const attached = available.map(row => row.directory || row.path);
				const state: DatabaseMappingDraft = databaseMappingDraft || {
					revision: result.revision || '',
					mappings: available.filter(row => row.configured !== false).map(row => ({ directory: row.directory || row.path,
						vcs: row.configuredVcs || (row.vcs === 'Git' ? 'Git' : 'None') })),
					ignoredRoots: [...(result.ignoredRoots || [])]
				};
				const clone = (): DatabaseMappingDraft => ({ revision: state.revision,
					mappings: state.mappings.map(row => ({ directory: row.directory, vcs: row.vcs })),
					ignoredRoots: [...state.ignoredRoots] });
				const stage = (next: DatabaseMappingDraft) => {
					databaseMappingDraft = next; message = ''; renderPage(); updateFooter();
				};
				const header = this.element('div', 'rb-directory-mapping-row');
				const directoryHeader = this.element('strong', 'rb-directory-mapping-path'); directoryHeader.textContent = 'Directory';
				const vcsHeader = this.element('strong', 'rb-directory-mapping-vcs'); vcsHeader.textContent = 'VCS';
				header.append(directoryHeader, vcsHeader); table.append(header);
				if (databaseMappingSelection >= state.mappings.length) databaseMappingSelection = -1;
				for (const [index, mapping] of state.mappings.entries()) {
					const row = this.element('button', 'rb-directory-mapping-row rb-settings-toolbar-choice');
					row.type = 'button'; row.setAttribute('aria-label', `Mapping ${mapping.directory}`);
					row.setAttribute('aria-selected', String(index === databaseMappingSelection));
					const directory = this.element('span', 'rb-directory-mapping-path'); directory.textContent = mapping.directory;
					const vcs = this.element('span', 'rb-directory-mapping-vcs'); vcs.textContent = mapping.vcs;
					row.append(directory, vcs);
					row.addEventListener('click', () => { databaseMappingSelection = index; renderPage(); });
					table.append(row);
				}
				if (!state.mappings.length) {
					const empty = this.element('p', 'rb-settings-note');
					empty.textContent = attached.length ? 'No directory mappings.' :
						'Open a project or attach a directory to view mappings.';
					table.append(empty);
				}
				const controls = this.element('div', 'rb-settings-toolbar-controls');
				const button = (label: string, enabled: boolean, action: () => void) => {
					const item = this.element('button', 'rb-clone-button'); item.type = 'button'; item.textContent = label;
					item.disabled = busy || !enabled; item.addEventListener('click', action); controls.append(item);
				};
				const edit = (index: number) => {
					const current = state.mappings[index];
					const panel = this.element('div', 'rb-settings-toolbar-popup');
					panel.setAttribute('role', 'dialog');
					panel.setAttribute('aria-label', current ? 'Edit VCS Directory Mapping' : 'Add VCS Directory Mapping');
					const title = this.element('h4', '');
					title.textContent = current ? 'Edit VCS Directory Mapping' : 'Add VCS Directory Mapping';
					const directory = this.element('input', 'rb-settings-input'); directory.type = 'text';
					directory.value = current?.directory || attached[0] || '';
					directory.setAttribute('aria-label', 'Directory');
					const browse = this.element('button', 'rb-clone-button'); browse.type = 'button'; browse.textContent = 'Browse…';
					browse.addEventListener('click', async () => {
						const picked = await fileDialog.showOpenDialog({ title: 'Select VCS directory',
							canSelectFiles: false, canSelectFolders: true, canSelectMany: false, availableFileSystems: ['file'] });
						if (picked?.[0]?.fsPath) directory.value = picked[0].fsPath;
					});
					const vcs = this.element('select', 'rb-clone-select'); vcs.setAttribute('aria-label', 'VCS');
					for (const value of ['Git', 'None']) {
						const option = this.element('option', ''); option.value = value; option.textContent = value;
						if (value === 'Git' && !result.gitAvailable) option.disabled = true;
						vcs.append(option);
					}
					vcs.value = current?.vcs || (result.gitAvailable ? 'Git' : 'None');
					const save = this.element('button', 'rb-clone-button rb-clone-primary');
					save.type = 'button'; save.textContent = 'OK';
					save.addEventListener('click', () => {
						const root = directory.value.trim();
						if (!attached.some(value => value === root)) {
							message = 'Attach this directory to the project before mapping it.'; updateFooter(); return;
						}
						const existingIndex = state.mappings.findIndex(row => row.directory === root);
						if (existingIndex >= 0 && existingIndex !== index &&
							(current || state.mappings[existingIndex].vcs !== 'None')) {
							message = 'This directory already has a mapping.'; updateFooter(); return;
						}
						const next = clone(); const mapping: IdeaMapping = { directory: root, vcs: vcs.value as 'Git' | 'None' };
						if (current) next.mappings[index] = mapping;
						else if (existingIndex >= 0) next.mappings[existingIndex] = mapping;
						else next.mappings.push(mapping);
						next.ignoredRoots = next.ignoredRoots.filter(value => value !== root);
						databaseMappingSelection = current ? index : existingIndex >= 0 ? existingIndex : next.mappings.length - 1;
						stage(next);
					});
					const dismiss = this.element('button', 'rb-clone-button'); dismiss.type = 'button';
					dismiss.textContent = 'Cancel'; dismiss.addEventListener('click', () => panel.remove());
					panel.append(title, directory, browse, vcs, save, dismiss); content.append(panel); directory.focus();
				};
				button('Add…', Boolean(result.gitAvailable && attached.length), () => edit(-1));
				button('Edit…', databaseMappingSelection >= 0 && databaseMappingSelection < state.mappings.length,
					() => edit(databaseMappingSelection));
				button('Remove', databaseMappingSelection >= 0 && databaseMappingSelection < state.mappings.length, () => {
					const next = clone(); next.mappings.splice(databaseMappingSelection, 1);
					databaseMappingSelection = -1; stage(next);
				});
				content.append(controls);
				const unregistered = [...new Set([...(result.unregisteredRoots || []),
					...available.filter(row => row.detected).map(row => row.directory || row.path)])].filter(root =>
					attached.includes(root) && !state.ignoredRoots.includes(root) &&
					!state.mappings.some(row => row.directory === root && row.vcs === 'Git'));
				if (unregistered.length) {
					const subtitle = this.element('h4', 'rb-settings-heading'); subtitle.textContent = 'Unregistered roots';
					content.append(subtitle);
					for (const root of unregistered) {
						const row = this.element('div', 'rb-directory-mapping-row');
						const path = this.element('span', 'rb-directory-mapping-path'); path.textContent = root;
						const addRoot = this.element('button', 'rb-clone-button'); addRoot.type = 'button';
						addRoot.textContent = 'Add roots'; addRoot.disabled = !result.gitAvailable;
						addRoot.addEventListener('click', () => {
							const next = clone(); const existing = next.mappings.find(item => item.directory === root);
							if (existing) existing.vcs = 'Git'; else next.mappings.push({ directory: root, vcs: 'Git' });
							stage(next);
						});
						const ignore = this.element('button', 'rb-clone-button'); ignore.type = 'button';
						ignore.textContent = 'Ignore';
						ignore.addEventListener('click', () => {
							const next = clone(); next.mappings = next.mappings.filter(item => item.directory !== root);
							next.ignoredRoots.push(root); databaseMappingSelection = -1; stage(next);
						});
						row.append(path, addRoot, ignore); content.append(row);
					}
				}
				if (state.ignoredRoots.length) {
					const subtitle = this.element('h4', 'rb-settings-heading'); subtitle.textContent = 'Ignored roots';
					content.append(subtitle);
					for (const root of state.ignoredRoots) {
						const row = this.element('div', 'rb-directory-mapping-row');
						const path = this.element('span', 'rb-directory-mapping-path'); path.textContent = root;
						const restore = this.element('button', 'rb-clone-button'); restore.type = 'button';
						restore.textContent = 'Unignore';
						restore.addEventListener('click', () => {
							const next = clone(); next.ignoredRoots = next.ignoredRoots.filter(item => item !== root); stage(next);
						});
						row.append(path, restore); content.append(row);
					}
				}
				if (!result.gitAvailable) {
					const unavailable = this.element('p', 'rb-settings-note');
					unavailable.textContent = 'Git integration is unavailable.';
					content.append(unavailable);
				}
			} catch (error) {
				if (closed || selectedPage !== 'version-control' || generation !== databaseMappingRenderGeneration) return;
				const failed = this.element('p', 'rb-settings-note');
				failed.textContent = error instanceof Error ? error.message : String(error);
				table.append(failed);
			}
		};
		const renderGithubAccountsPage = async (): Promise<void> => {
			const generation = ++githubAccountsRenderGeneration;
			type Account = { id: string; provider: 'github' | 'githubEnterprise'; server: string;
				accountLabel: string; source: 'legacy' | 'saved' | 'session' | 'external'; defaultForProject: boolean };
			let accounts: Account[] = [];
			const heading = this.element('h3', 'rb-settings-heading'); heading.textContent = 'GitHub';
			const statusLine = this.element('p', 'rb-settings-note'); statusLine.setAttribute('role', 'status');
			statusLine.textContent = 'Loading accounts…';
			const toolbar = this.element('div', 'rb-settings-plugin-toolbar rb-settings-github-toolbar');
			const add = this.element('button', 'rb-clone-button'); add.type = 'button'; add.textContent = 'Add';
			add.setAttribute('aria-haspopup', 'menu'); add.setAttribute('aria-expanded', 'false');
			const setDefault = this.element('button', 'rb-clone-button'); setDefault.type = 'button';
			setDefault.textContent = 'Set as Default';
			const remove = this.element('button', 'rb-clone-button'); remove.type = 'button'; remove.textContent = 'Remove';
			const menu = this.element('div', 'rb-settings-toolbar-popup rb-settings-github-add-menu'); menu.setAttribute('role', 'menu');
			menu.setAttribute('aria-label', 'Add GitHub account'); menu.hidden = true;
			const list = this.element('div', 'rb-settings-github-accounts'); list.setAttribute('role', 'listbox');
			list.setAttribute('aria-label', 'GitHub accounts');
			const selected = () => accounts.find(account => account.id === githubAccountSelection);
			const updateActions = () => {
				const account = selected();
				setDefault.disabled = !account || account.defaultForProject ||
					Number(this.context.getContextKeyValue('workspaceFolderCount')) === 0;
				remove.disabled = !account || account.source === 'external';
			};
			const renderAccounts = () => {
				list.replaceChildren();
				if (!accounts.some(account => account.id === githubAccountSelection)) githubAccountSelection = accounts[0]?.id;
				for (const account of accounts) {
					const row = this.element('button', 'rb-settings-github-account'); row.type = 'button';
					row.setAttribute('role', 'option');
					row.setAttribute('aria-selected', String(account.id === githubAccountSelection));
					row.setAttribute('aria-label', `${account.accountLabel} · ${account.server}`);
					const label = this.element('strong', ''); label.textContent = account.accountLabel;
					const server = this.element('span', ''); server.textContent = account.server;
					const marker = this.element('span', ''); marker.textContent = account.defaultForProject ? 'Default' : '';
					row.append(label, server, marker);
					row.addEventListener('click', () => {
						githubAccountSelection = account.id;
						for (const item of list.children) item.setAttribute('aria-selected', String(item === row));
						updateActions();
					});
					list.append(row);
				}
				if (!accounts.length) {
					const empty = this.element('p', 'rb-settings-note'); empty.textContent = 'No GitHub accounts.';
					list.append(empty);
				}
				updateActions();
			};
			const refreshAccounts = async () => {
				try {
					const result = await this.commands.executeCommand<{ status: string; accounts?: Account[]; message?: string }>(
						'rocketbrain.cloneAccountsDetailed');
					if (closed || selectedPage !== 'github-accounts' || generation !== githubAccountsRenderGeneration) return;
					if (result?.status !== 'listed') { statusLine.textContent = result?.message || 'Accounts could not be listed.'; return; }
					accounts = (result.accounts || []).filter(account => account.provider === 'github' || account.provider === 'githubEnterprise');
					statusLine.textContent = '';
					renderAccounts();
				} catch { if (!closed && generation === githubAccountsRenderGeneration) statusLine.textContent = 'Accounts could not be listed.'; }
			};
			const closeMenu = () => { menu.hidden = true; add.setAttribute('aria-expanded', 'false'); };
			const finishAccountDialog = () => {
				if (!closeGithubAccountDialog) return;
				void this.commands.executeCommand('rocketbrain.cancelCloneAuthentication').then(undefined, () => {});
				closeGithubAccountDialog();
			};
			const openTokenDialog = (provider: 'github' | 'githubEnterprise') => {
				closeMenu();
				const accountBackdrop = this.element('div', 'rb-clone-backdrop rb-settings-account-backdrop');
				const accountDialog = this.element('div', 'rb-clone-dialog rb-settings-account-dialog');
				accountDialog.setAttribute('role', 'dialog'); accountDialog.setAttribute('aria-modal', 'true');
				accountDialog.setAttribute('aria-label', provider === 'github' ? 'Add GitHub Account' : 'Add GitHub Enterprise Account');
				const title = this.element('h3', 'rb-settings-heading');
				title.textContent = provider === 'github' ? 'Add GitHub Account' : 'Add GitHub Enterprise Account';
				const server = this.element('input', 'rb-settings-input'); server.type = 'text';
				server.value = provider === 'github' ? 'https://github.com' : '';
				server.setAttribute('aria-label', 'Server'); server.autocomplete = 'off';
				const token = this.element('input', 'rb-settings-input'); token.type = 'password';
				token.setAttribute('aria-label', 'Token'); token.autocomplete = 'off';
				const generate = this.element('button', 'rb-clone-button'); generate.type = 'button'; generate.textContent = 'Generate';
				const dialogStatus = this.element('p', 'rb-settings-note'); dialogStatus.setAttribute('role', 'alert');
				const actions = this.element('div', 'rb-clone-actions');
				const save = this.element('button', 'rb-clone-button rb-clone-primary'); save.type = 'button'; save.textContent = 'Add Account';
				const dismiss = this.element('button', 'rb-clone-button'); dismiss.type = 'button'; dismiss.textContent = 'Cancel';
				let accountBusy = false;
				const close = () => {
					accountBackdrop.remove();
					if (closeGithubAccountDialog === close) closeGithubAccountDialog = undefined;
					add.focus();
				};
				closeGithubAccountDialog = close;
				const tokenTarget = () => {
					try {
						const raw = server.value.trim();
						const origin = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
						if (origin.protocol !== 'https:' || !origin.hostname || origin.username || origin.password ||
							origin.search || origin.hash || origin.pathname !== '/') return;
						return new URL('/settings/tokens/new', origin);
					} catch { return; }
				};
				const updateGenerate = () => { generate.disabled = !tokenTarget(); };
				server.addEventListener('input', updateGenerate); updateGenerate();
				generate.addEventListener('click', () => {
					const target = tokenTarget();
					if (!target) { dialogStatus.textContent = 'Enter an HTTPS server address.'; return; }
					void this.commands.executeCommand('vscode.open', URI.parse(target.toString()))
						.catch(() => { dialogStatus.textContent = 'Could not open the token page.'; });
				});
				dismiss.addEventListener('click', finishAccountDialog);
				save.addEventListener('click', () => { void (async () => {
					if (accountBusy) return;
					if (!token.value.trim() || !tokenTarget()) { dialogStatus.textContent = 'Enter a server and token.'; return; }
					accountBusy = true; save.disabled = true; dialogStatus.textContent = 'Adding account…';
					try {
						const result = await this.commands.executeCommand<{ status: string; message?: string }>(
							'rocketbrain.cloneAuthenticate', { provider, server: server.value.trim(), token: token.value,
								rememberToken: true });
						if (closeGithubAccountDialog !== close || closed) return;
						if (result?.status !== 'connected') { dialogStatus.textContent = result?.message || 'Account could not be added.'; return; }
						close(); void renderPage();
					} catch { if (closeGithubAccountDialog === close) dialogStatus.textContent = 'Account could not be added.'; }
					finally { accountBusy = false; save.disabled = false; token.value = ''; }
				})(); });
				accountDialog.addEventListener('keydown', event => {
					if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finishAccountDialog(); }
					else if (event.key === 'Tab') {
						const focusable = [...accountDialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')];
						const first = focusable[0], last = focusable.at(-1);
						if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
						else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
					}
				});
				accountDialog.append(title);
				if (provider === 'githubEnterprise') accountDialog.append(server);
				accountDialog.append(token, generate, dialogStatus, actions);
				actions.append(dismiss, save); accountBackdrop.append(accountDialog); backdrop.append(accountBackdrop);
				document.defaultView?.requestAnimationFrame(() => (provider === 'githubEnterprise' ? server : token).focus());
			};
			const addOption = (label: string, action: () => void) => {
				const option = this.element('button', 'rb-clone-button'); option.type = 'button';
				option.textContent = label; option.setAttribute('role', 'menuitem');
				option.addEventListener('click', action); menu.append(option);
			};
			addOption('Log In via GitHub', () => { closeMenu(); statusLine.textContent = 'Connecting to GitHub…';
				void this.commands.executeCommand<{ status: string; message?: string }>('rocketbrain.cloneAuthenticate',
					{ provider: 'github', server: 'https://github.com' })
					.then(result => { if (closed || selectedPage !== 'github-accounts') return;
						if (result?.status === 'connected') void renderPage();
						else statusLine.textContent = result?.message || 'GitHub sign-in did not complete.'; })
					.catch(() => { if (!closed) statusLine.textContent = 'GitHub sign-in did not complete.'; });
			});
			addOption('Log In with Token', () => openTokenDialog('github'));
			addOption('Log In to GitHub Enterprise', () => openTokenDialog('githubEnterprise'));
			add.addEventListener('click', () => { menu.hidden = !menu.hidden;
				add.setAttribute('aria-expanded', String(!menu.hidden));
				if (!menu.hidden) (menu.firstElementChild as HTMLElement | null)?.focus(); });
			menu.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); closeMenu(); add.focus(); }
			});
			setDefault.addEventListener('click', () => { const account = selected(); if (!account) return;
				void this.commands.executeCommand<{ status: string; message?: string }>('rocketbrain.cloneSetDefaultAccount',
					{ provider: account.provider, server: account.server, accountId: account.id })
					.then(result => { if (closed || selectedPage !== 'github-accounts') return;
						if (result?.status === 'selected') void renderPage();
						else statusLine.textContent = result?.message || 'Default account was not changed.'; })
					.catch(() => { if (!closed) statusLine.textContent = 'Default account was not changed.'; });
			});
			remove.addEventListener('click', () => { const account = selected(); if (!account) return;
				void this.commands.executeCommand<{ status: string; message?: string }>('rocketbrain.cloneRemoveAccount',
					{ provider: account.provider, server: account.server, accountId: account.id })
					.then(result => { if (closed || selectedPage !== 'github-accounts') return;
						if (result?.status === 'removed') { githubAccountSelection = undefined; void renderPage(); }
						else statusLine.textContent = result?.message || 'Account was not removed.'; })
					.catch(() => { if (!closed) statusLine.textContent = 'Account was not removed.'; });
			});
			toolbar.append(add, setDefault, remove); content.append(heading, toolbar, menu, statusLine, list);
			const sshField = settingsPages.find(page => page.id === 'github-accounts')!.fields[0];
			if (fieldAvailable(sshField)) {
				const inspected = configuration.inspect<boolean>(sshField.key);
				const draftKey = `${ConfigurationTarget.USER}:${sshField.key}`;
				const row = this.element('label', 'rb-settings-field');
				const label = this.element('span', 'rb-settings-field-name'); label.textContent = sshField.label;
				const toggle = this.element('input', 'rb-settings-input'); toggle.type = 'checkbox';
				toggle.setAttribute('aria-label', sshField.label);
				toggle.checked = Boolean(drafts.get(draftKey)?.value ?? inspected?.userValue ?? inspected?.defaultValue);
				toggle.disabled = inspected?.policyValue !== undefined;
				toggle.addEventListener('change', () => {
					drafts.set(draftKey, { field: sshField, value: toggle.checked, target: ConfigurationTarget.USER });
					message = ''; updateFooter();
				});
				const description = this.element('small', 'rb-settings-field-description');
				description.textContent = toggle.disabled ? 'Managed by policy' : sshField.description;
				row.append(label, toggle, description); content.append(row);
			}
			updateActions();
			await refreshAccounts();
		};
		const renderCodeFoldingPage = (page: SettingsPage): void => {
			const heading = this.element('h3', 'rb-settings-heading'); heading.textContent = page.path.join(' › ');
			content.append(heading);
			const arrowsField = page.fields[0];
			if (fieldAvailable(arrowsField)) {
				const inspected = configuration.inspect<string>(arrowsField.key);
				const draftKey = `${ConfigurationTarget.USER}:${arrowsField.key}`;
				const current = inspected?.policyValue ?? drafts.get(draftKey)?.value ??
					inspected?.userValue ?? inspected?.defaultValue ?? 'mouseover';
				const row = this.element('div', 'rb-settings-field');
				const checkboxLabel = this.element('label', 'rb-settings-field-name');
				const show = this.element('input', 'rb-settings-input'); show.type = 'checkbox';
				show.setAttribute('aria-label', arrowsField.label); show.checked = current !== 'never';
				const name = this.element('span', ''); name.textContent = arrowsField.label;
				checkboxLabel.append(show, name); row.append(checkboxLabel);
				const mode = this.element('select', 'rb-clone-select');
				mode.setAttribute('aria-label', 'Show code folding arrows mode');
				for (const [value, label] of [['always', 'Always'], ['mouseover', 'On mouse hover']]) {
					const option = this.element('option', ''); option.value = value; option.textContent = label; mode.append(option);
				}
				mode.value = current === 'always' ? 'always' : 'mouseover';
				show.disabled = inspected?.policyValue !== undefined;
				mode.disabled = !show.checked || show.disabled;
				if (arrowsField.key === options.settingKey) initialSettingFocus = show;
				const stage = () => {
					drafts.set(draftKey, { field: arrowsField, value: show.checked ? mode.value : 'never',
						target: ConfigurationTarget.USER });
					mode.disabled = !show.checked; message = ''; updateFooter();
				};
				show.addEventListener('change', stage); mode.addEventListener('change', stage);
				const description = this.element('small', 'rb-settings-field-description');
				description.textContent = inspected?.policyValue !== undefined ? 'Managed by policy' : arrowsField.description;
				row.append(mode, description); content.append(row);
				const bottom = this.element('label', 'rb-settings-field');
				const bottomInput = this.element('input', 'rb-settings-input'); bottomInput.type = 'checkbox';
				bottomInput.disabled = true; bottomInput.setAttribute('aria-label', 'Show bottom arrows');
				const bottomText = this.element('span', 'rb-settings-field-name'); bottomText.textContent = 'Show bottom arrows';
				const bottomNote = this.element('small', 'rb-settings-field-description');
				bottomNote.textContent = 'Not available yet.';
				bottom.append(bottomInput, bottomText, bottomNote); content.append(bottom);
			}
			const importsField = page.fields[1];
			const section = this.element('h4', 'rb-settings-heading'); section.textContent = 'Fold by default';
			content.append(section);
			if (fieldAvailable(importsField)) {
				const inspected = configuration.inspect<boolean>(importsField.key);
				const draftKey = `${ConfigurationTarget.USER}:${importsField.key}`;
				const current = inspected?.policyValue ?? drafts.get(draftKey)?.value ??
					inspected?.userValue ?? inspected?.defaultValue ?? false;
				const row = this.element('label', 'rb-settings-field');
				const name = this.element('span', 'rb-settings-field-name'); name.textContent = importsField.label;
				const input = this.element('input', 'rb-settings-input'); input.type = 'checkbox';
				input.setAttribute('aria-label', importsField.label); input.checked = Boolean(current);
				input.disabled = inspected?.policyValue !== undefined;
				if (importsField.key === options.settingKey) initialSettingFocus = input;
				input.addEventListener('change', () => {
					drafts.set(draftKey, { field: importsField, value: input.checked, target: ConfigurationTarget.USER });
					message = ''; updateFooter();
				});
				const description = this.element('small', 'rb-settings-field-description');
				description.textContent = inspected?.policyValue !== undefined ? 'Managed by policy' : importsField.description;
				row.append(name, input, description); content.append(row);
			}
			const note = this.element('p', 'rb-settings-note');
			note.textContent = 'Other fold-by-default categories are not available yet.'; content.append(note);
		};
		const renderFileColorsPage = (): void => {
			const heading = this.element('h3', 'rb-settings-heading'); heading.textContent = 'Appearance & Behavior › File Colors';
			content.append(heading);
			const available = Boolean(fileColorsProjectKey && fileColorsProjectKey === this.fileColorsStorageKey() && this.layoutStorage);
			const state = fileColorsDraft ?? this.savedFileColors();
			const stage = (change: (next: FileColorsState) => void): void => {
				const next = copyFileColors(fileColorsDraft ?? this.savedFileColors());
				change(next); fileColorsDraft = next; message = ''; updateFooter(); renderPage();
			};
			if (!available) {
				const note = this.element('p', 'rb-settings-note');
				note.textContent = 'Attach a project folder to save local file colors for this project.'; content.append(note);
			}
			for (const [key, label] of [['enabled', 'Enable file colors'],
				['editorTabs', 'Use in editor tabs']] as const) {
				const row = this.element('label', 'rb-settings-field');
				const name = this.element('span', 'rb-settings-field-name'); name.textContent = label;
				const input = this.element('input', 'rb-settings-input'); input.type = 'checkbox';
				input.setAttribute('aria-label', label); input.checked = state[key]; input.disabled = !available;
				input.addEventListener('change', () => stage(next => { next[key] = input.checked; }));
				row.append(name, input); content.append(row);
			}
			const projectRow = this.element('label', 'rb-settings-field');
			const projectName = this.element('span', 'rb-settings-field-name'); projectName.textContent = 'Use in project view';
			const projectInput = this.element('input', 'rb-settings-input'); projectInput.type = 'checkbox';
			projectInput.disabled = true; projectInput.setAttribute('aria-label', 'Use in project view');
			const projectNote = this.element('small', 'rb-settings-field-description');
			projectNote.textContent = 'Files tree and search-result backgrounds are not available yet.';
			projectRow.append(projectName, projectInput, projectNote); content.append(projectRow);
			const manage = this.element('button', 'rb-clone-button'); manage.type = 'button';
			manage.textContent = 'Manage Scopes…';
			manage.disabled = !pages.some(page => page.id === 'file-scopes');
			manage.addEventListener('click', () => {
				selectedPage = 'file-scopes'; renderNavigation(); renderPage();
			});
			content.append(manage);
			const section = this.element('h4', 'rb-settings-heading'); section.textContent = 'Configure colors';
			content.append(section);
			const local = this.element('h5', 'rb-settings-heading'); local.textContent = 'Local'; content.append(local);
			const columns = this.element('div', 'rb-file-color-columns');
			for (const label of ['Scope', 'Color', 'Order', 'Share through VCS']) {
				const cell = this.element('span', ''); cell.textContent = label; columns.append(cell);
			}
			content.append(columns);
			const list = this.element('div', 'rb-file-colors-list');
			for (const [index, association] of state.associations.entries()) {
				const row = this.element('div', 'rb-file-color-row');
				const name = this.element('span', 'rb-settings-field-name');
				name.textContent = fileColorScopes.find(scope => scope.id === association.scopeId)?.name ||
					association.scopeId;
				const color = this.element('input', 'rb-file-color-picker'); color.type = 'color';
				color.setAttribute('aria-label', `Color for ${name.textContent}`);
				color.value = association.color; color.disabled = !available;
				color.addEventListener('change', () => stage(next => {
					if (/^#[0-9a-fA-F]{6}$/.test(color.value)) next.associations[index].color = color.value.toLowerCase();
				}));
				const up = this.element('button', 'rb-clone-button'); up.type = 'button'; up.textContent = 'Up';
				up.disabled = !available || index === 0;
				up.addEventListener('click', () => stage(next => {
					[next.associations[index - 1], next.associations[index]] =
						[next.associations[index], next.associations[index - 1]];
				}));
				const down = this.element('button', 'rb-clone-button'); down.type = 'button'; down.textContent = 'Down';
				down.disabled = !available || index === state.associations.length - 1;
				down.addEventListener('click', () => stage(next => {
					[next.associations[index], next.associations[index + 1]] =
						[next.associations[index + 1], next.associations[index]];
				}));
				const remove = this.element('button', 'rb-clone-button'); remove.type = 'button'; remove.textContent = 'Remove';
				remove.disabled = !available;
				remove.addEventListener('click', () => stage(next => { next.associations.splice(index, 1); }));
				const share = this.element('input', 'rb-settings-input'); share.type = 'checkbox'; share.disabled = true;
				share.setAttribute('aria-label', `Share ${name.textContent} through VCS`);
				row.append(name, color, up, down, remove, share); list.append(row);
			}
			content.append(list);
			const addRow = this.element('div', 'rb-file-color-add');
			const select = this.element('select', 'rb-clone-select'); select.setAttribute('aria-label', 'Scope to color');
			const unused = fileColorScopes.filter(scope => !state.associations.some(item => item.scopeId === scope.id));
			for (const scope of unused) {
				const option = this.element('option', ''); option.value = scope.id; option.textContent = scope.name;
				select.append(option);
			}
			select.value = unused[0]?.id || '';
			const add = this.element('button', 'rb-clone-button'); add.type = 'button'; add.textContent = 'Add';
			add.disabled = !available || !unused.length || state.associations.length >= 24;
			add.addEventListener('click', () => {
				if (!unused.some(scope => scope.id === select.value)) return;
				stage(next => { next.associations.push({ scopeId: select.value, color: '#b8cbe8' }); });
			});
			addRow.append(select, add); content.append(addRow);
			const order = this.element('p', 'rb-settings-note');
			order.textContent = 'The last matching association wins. Shared colors through VCS are not available yet.';
			content.append(order);
		};
		const renderPage = () => {
			if (closed) return;
			content.replaceChildren();
			const page = pages.find(item => item.id === selectedPage);
			if (!page) return;
			if (page.id === 'plugins') { renderPluginPage(); return; }
			if (page.id === 'keymap') { renderKeymapPage(); return; }
			if (page.id === 'quick-lists') { renderQuickListsPage(); return; }
			if (page.id === 'todo') { renderTodoPage(); return; }
			if (page.id === 'editor-code-folding') { renderCodeFoldingPage(page); return; }
			if (page.id === 'file-scopes') { void renderFileScopesPage(); return; }
			if (page.id === 'file-colors') { renderFileColorsPage(); return; }
			if (page.id === 'menus-toolbars') { renderToolbarPage(); return; }
			if (page.id === 'github-accounts') { void renderGithubAccountsPage(); return; }
			if (page.id === 'version-control') {
				if (this.currentMode() === 'java') void renderIdeaDirectoryMappingsPage();
				else void renderDirectoryMappingsPage();
				return;
			}
			const heading = this.element('h3', 'rb-settings-heading'); heading.textContent = page.path.join(' › ');
			content.append(heading);
			if (page.note) {
				const note = this.element('p', 'rb-settings-note'); note.textContent = page.note;
				content.append(note);
			}
			const fields = page.fields.filter(fieldAvailable);
			if (!fields.length) return;
			let gitTestRevision = 0;
			let gitTestResult: HTMLElement | undefined;
			const scope = this.element('label', 'rb-settings-scope');
			const caption = this.element('span', ''); caption.textContent = 'Settings for';
			if (forNewProjects) {
				const label = this.element('span', ''); label.textContent = 'New projects';
				scope.append(caption, label);
			} else {
				const select = this.element('select', 'rb-clone-select'); select.setAttribute('aria-label', 'Settings scope');
				for (const [value, label] of [[ConfigurationTarget.USER, 'This application'],
					[ConfigurationTarget.WORKSPACE, 'Current project']] as const) {
					if (value === ConfigurationTarget.WORKSPACE && Number(this.context.getContextKeyValue('workspaceFolderCount')) === 0) continue;
					const option = this.element('option', ''); option.value = String(value); option.textContent = label;
					select.append(option);
				}
				select.value = String(target);
				select.addEventListener('change', () => { target = Number(select.value) as Target; renderPage(); });
				scope.append(caption, select);
			}
			if (forNewProjects || fields.some(field => field.source !== 'layout' && field.source !== 'application')) content.append(scope);
			for (const field of fields) {
				const inspected = field.source === 'layout' ? undefined : configuration.inspect<unknown>(field.key);
				const fieldTarget = field.source === 'layout' || field.source === 'application'
					? ConfigurationTarget.USER : target;
				const value = field.source === 'layout' ? layoutValue(field.key) : fieldTarget === ConfigurationTarget.USER
					? inspected?.userValue ?? inspected?.defaultValue
					: inspected?.workspaceValue ?? inspected?.userValue ?? inspected?.defaultValue;
				const draftKey = `${fieldTarget}:${field.key}`;
				const current = drafts.get(draftKey)?.value ?? value;
				const row = this.element('label', page.id === 'git' && field.key === 'rocketbrain.git.executablePath'
					? 'rb-settings-field rb-settings-git-executable-field' : 'rb-settings-field');
				const label = this.element('span', 'rb-settings-field-name'); label.textContent = field.label;
				let control: HTMLInputElement | HTMLSelectElement;
				if (field.kind === 'select') {
					const input = this.element('select', 'rb-clone-select');
					for (const item of field.options || []) {
						const option = this.element('option', ''); option.value = item.value; option.textContent = item.label;
						option.disabled = item.disabled === true;
						input.append(option);
					}
					input.value = String(current ?? ''); control = input;
				} else {
					const input = this.element('input', 'rb-settings-input'); input.type = field.kind;
					if (field.kind === 'checkbox') input.checked = field.toggleValues
						? current !== field.toggleValues.disabled : Boolean(current);
					else {
						input.value = String(current ?? '');
						if (field.min !== undefined) input.min = String(field.min);
						if (field.max !== undefined) input.max = String(field.max);
					}
					control = input;
				}
				control.setAttribute('aria-label', field.label);
				if (field.key === options.settingKey) initialSettingFocus = control;
				control.disabled = inspected?.policyValue !== undefined;
				const saveDraft = () => {
					const next = field.kind === 'checkbox' ? (control as HTMLInputElement).checked : control.value;
					drafts.set(draftKey, { field, value: next, target: fieldTarget }); message = ''; updateFooter();
					if (page.id === 'git' && field.key === 'rocketbrain.git.executablePath') {
						gitTestRevision++;
						if (gitTestResult) gitTestResult.textContent = '';
					}
				};
				control.addEventListener(field.kind === 'number' || field.kind === 'text' ? 'input' : 'change', saveDraft);
				const description = this.element('small', 'rb-settings-field-description');
				description.textContent = inspected?.policyValue !== undefined ? 'Managed by policy' : field.description;
				if (page.id === 'git' && field.key === 'rocketbrain.git.executablePath') {
					const browse = this.element('button', 'rb-clone-button'); browse.type = 'button';
					browse.textContent = 'Browse…'; browse.setAttribute('aria-label', 'Browse Git executable');
					browse.disabled = control.disabled;
					browse.addEventListener('click', () => { void (async () => {
						const picked = await fileDialog.showOpenDialog({ title: 'Select Git executable',
							canSelectFiles: true, canSelectFolders: false, canSelectMany: false });
						if (!picked?.[0] || closed) return;
						control.value = picked[0].fsPath; saveDraft();
					})().catch(() => { message = 'Could not select the Git executable.'; updateFooter(); }); });
					row.append(label, control, browse, description);
				} else row.append(label, control, description);
				content.append(row);
			}
			if (page.id === 'git') {
				const test = this.element('button', 'rb-clone-button'); test.type = 'button'; test.textContent = 'Test';
				const result = this.element('p', 'rb-settings-note'); result.setAttribute('role', 'status');
				gitTestResult = result;
				test.addEventListener('click', () => { void (async () => {
					const key = 'rocketbrain.git.executablePath';
					const value = drafts.get(`${ConfigurationTarget.USER}:${key}`)?.value ??
						configuration.getValue<string>(key) ?? '';
					const revision = gitTestRevision;
					const stillCurrent = () => !closed && selectedPage === 'git' &&
						gitTestRevision === revision &&
						(drafts.get(`${ConfigurationTarget.USER}:${key}`)?.value ??
							configuration.getValue<string>(key) ?? '') === value;
					test.disabled = true; result.textContent = 'Testing Git…';
					try {
						const checked = await this.commands.executeCommand<{ status: string; version?: string; message?: string }>(
							'rocketbrain.git.testExecutable', { path: value });
						if (stillCurrent()) result.textContent = checked?.status === 'available'
							? checked.version || 'Git is available.' : checked?.message || 'Git executable test failed.';
					} catch { if (stillCurrent()) result.textContent = 'Git executable test failed.'; }
					finally { test.disabled = false; }
				})().catch(() => { result.textContent = 'Git executable test failed.'; test.disabled = false; }); });
				content.append(test, result);
			}
			if (page.id === 'updates') {
				const check = this.element('button', 'rb-clone-button'); check.type = 'button';
				check.textContent = 'Check for Updates';
				check.addEventListener('click', () => {
					if (fields.some(field => drafts.has(`${ConfigurationTarget.USER}:${field.key}`))) {
						message = 'Apply update settings before checking for updates.'; updateFooter(); return;
					}
					void this.commands.executeCommand('rocketbrain.desktop.checkForUpdates')
						.catch(error => { message = `Update check could not start: ${String(error)}`; updateFooter(); });
				});
				content.append(check);
			}
		};
		const applyChanges = async (): Promise<boolean> => {
			if (busy || closed) return false;
			if (todoDraft) {
				const problem = validateTodo(todoDraft);
				if (problem) { message = problem; updateFooter(); return false; }
			}
			if (quickListDraft) {
				const normalized = readQuickLists(quickListDraft);
				if (normalized.length !== quickListDraft.length ||
					new Set(normalized.map(list => list.name.toLocaleLowerCase())).size !== normalized.length) {
					message = 'Quick List names must be unique and contain 1 to 80 characters.';
					updateFooter(); return false;
				}
				const deleted = new Set(this.quickLists.filter(list => !normalized.some(next => next.id === list.id))
					.map(list => quickListCommandPrefix + list.id));
				if (keybindings.getKeybindings().some(item => item.command && deleted.has(item.command) && !item.isDefault)) {
					message = 'Remove the deleted Quick List shortcut in Keymap before applying this change.';
					updateFooter(); return false;
				}
			}
			for (const draft of drafts.values()) {
				if (draft.field.key === 'rocketbrain.java.newProject.defaultParent') {
					const parent = String(draft.value).trim();
					const absolute = isWindows ? /^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)/u.test(parent)
						: parent.startsWith('/');
					if (parent && !absolute) {
						message = 'Default project directory must be an absolute path.';
						updateFooter(); return false;
					}
				}
				if (draft.field.kind !== 'number') continue;
				const number = Number(draft.value);
				if (draft.field.key === 'rocketbrain.database.dataEditor.filterHistorySize' &&
					!Number.isInteger(number)) {
					message = 'Filter history size must be a whole number between 0 and 100.';
					updateFooter(); return false;
				}
				if (!String(draft.value).trim() || !Number.isFinite(number) ||
					(draft.field.min !== undefined && number < draft.field.min) ||
					(draft.field.max !== undefined && number > draft.field.max)) {
					message = `${draft.field.label} must be between ${draft.field.min} and ${draft.field.max}.`;
					updateFooter(); return false;
				}
			}
			for (const draft of keybindingDrafts.values()) {
				if (draft.kind !== 'add' && draft.kind !== 'edit') continue;
				const key = draft.key?.trim() || '';
				if (!key || !keybindings.resolveUserBinding(key).length) {
					message = `Choose a valid shortcut for ${draft.item.command}.`; updateFooter(); return false;
				}
				if (keymapConflicts(draft).length && !draft.conflictReviewed) {
					message = `Review the shortcut conflict for ${draft.item.command}.`; updateFooter(); return false;
				}
			}
			busy = true; message = 'Applying changes…'; updateFooter();
			let applied = 0, failed = 0, pluginApplied = 0;
			for (const [id, draft] of [...drafts]) {
				try {
					const value = draft.field.toggleValues
						? (draft.value ? draft.field.toggleValues.enabled : draft.field.toggleValues.disabled)
						: draft.field.kind === 'number' || draft.field.valueType === 'number' ? Number(draft.value)
						: draft.field.valueType === 'boolean' ? draft.value === 'true' : draft.value;
					if (draft.field.key === 'rocketbrain.database.showResultsIn') {
						let allowed: boolean | undefined;
						try { allowed = await this.commands.executeCommand<boolean>('rocketbrain.results.canChangeLocation', value); }
						catch { /* The database extension may not have activated yet. */ }
						if (allowed === false || value === 'editor' && allowed !== true) {
							throw new Error('Finish or close the active result and its pending edits before moving query results.');
						}
					}
					if (draft.field.source === 'layout') {
						if (draft.field.key === mainMenuPlacementStorageKey) await this.saveMainMenuPlacement(String(value));
						else applyLayoutValue(draft.field.key, Boolean(value));
					}
					else {
						await configuration.updateValue(draft.field.key, value, draft.target);
						if (draft.field.key === 'rocketbrain.database.showResultsIn') this.placeQueryResults(value);
					}
					drafts.delete(id); applied++;
				} catch (error) { failed++; message = `${draft.field.label}: ${String(error)}`; }
			}
			if (toolbarDraft) {
				try { this.saveToolbarState(toolbarDraft); toolbarDraft = undefined; applied++; }
				catch (error) { failed++; message = `Main Toolbar: ${String(error)}`; }
			}
			if (mainMenuDraft) {
				try { this.saveMainMenuState(mainMenuDraft); mainMenuDraft = undefined; applied++; }
				catch (error) { failed++; message = `Main Menu: ${String(error)}`; }
			}
			if (quickListDraft) {
				try {
					const next = readQuickLists(quickListDraft);
					await configuration.updateValue(quickListsSetting, next, ConfigurationTarget.USER);
					this.quickLists = next; this.syncQuickListCommands();
					quickListDraft = undefined; applied++;
				} catch (error) { failed++; message = `Quick Lists: ${String(error)}`; }
			}
			if (todoDraft) {
				const patternsKey = 'rocketbrain.database.todoPatterns';
				const filtersKey = 'rocketbrain.database.todoFilters';
				const oldPatterns = configuration.inspect<TodoPatternSetting[]>(patternsKey)?.userValue;
				const oldFilters = configuration.inspect<TodoFilterSetting[]>(filtersKey)?.userValue;
				try {
					await configuration.updateValue(patternsKey, todoDraft.patterns, ConfigurationTarget.USER);
					await configuration.updateValue(filtersKey, todoDraft.filters, ConfigurationTarget.USER);
					todoDraft = undefined; applied++;
				} catch (error) {
					const restorationErrors: string[] = [];
					for (const [key, value] of [[filtersKey, oldFilters], [patternsKey, oldPatterns]] as const) {
						try { await configuration.updateValue(key, value, ConfigurationTarget.USER); }
						catch (restoreError) { restorationErrors.push(`${key}: ${String(restoreError)}`); }
					}
					failed++;
					message = `TODO: ${String(error)}` + (restorationErrors.length
						? `. Previous settings could not be fully restored: ${restorationErrors.join('; ')}`
						: '. Previous settings restored.');
				}
			}
			if (fileScopeDraft?.dirty) {
				try {
					const state = await this.commands.executeCommand<{ revision: number; scopes: DataGripFileScopeSetting[] }>(
						'rocketbrain.db.saveFileScopes', fileScopeDraft.scopes, fileScopeDraft.revision);
					if (!state || !Number.isSafeInteger(state.revision) || !Array.isArray(state.scopes)) {
						throw new Error('File scopes did not return a saved state.');
					}
					fileScopeDraft = { revision: state.revision, scopes: state.scopes.map(scope => ({ ...scope })), dirty: false };
					applied++;
					await this.refreshFileColoredTab();
				} catch (error) { failed++; message = `Scopes: ${String(error)}`; }
			}
			if (fileColorsDraft) {
				try {
					if (!fileColorsProjectKey || fileColorsProjectKey !== this.fileColorsStorageKey() || !this.layoutStorage) {
						throw new Error('The project changed. Reopen File Colors for the current project.');
					}
					const serialized = JSON.stringify(fileColorsDraft);
					const checked = readFileColors(serialized);
					if (checked.enabled !== fileColorsDraft.enabled || checked.editorTabs !== fileColorsDraft.editorTabs ||
						checked.associations.length !== fileColorsDraft.associations.length) throw new Error('Review the scope and color associations.');
					this.layoutStorage.setItem(fileColorsProjectKey, serialized);
					fileColorsDraft = undefined; applied++;
					void this.refreshFileColoredTab();
				} catch (error) { failed++; message = `File Colors: ${String(error)}`; }
			}
			if (ideaMappingDraft) {
				try {
					const result = await this.commands.executeCommand<{ status?: string }>(
						'rocketbrain.idea.vcs.applyDirectoryMappings', ideaMappingDraft);
					if (result?.status !== 'applied') throw new Error('Directory mappings were not applied.');
					ideaMappingDraft = undefined; applied++;
				} catch (error) { failed++; message = `Directory Mappings: ${String(error)}`; }
			}
			if (databaseMappingDraft) {
				try {
					const result = await this.commands.executeCommand<{ status?: string; message?: string }>(
						'rocketbrain.db.project.applyDirectoryMappings', databaseMappingDraft);
					if (result?.status !== 'applied') throw new Error(result?.message || 'Directory mappings were not applied.');
					databaseMappingDraft = undefined; applied++;
				} catch (error) { failed++; message = `Directory Mappings: ${String(error)}`; }
			}
			for (const [id, draft] of [...pluginDrafts]) {
				try {
					if (draft.kind === 'disk' && draft.uri) await extensions.install(draft.uri);
					else if (draft.kind === 'install' && draft.extension) await extensions.install(draft.extension);
					else if (draft.extension) await extensions.setEnablement(draft.extension,
						draft.kind === 'enable' ? EnablementState.EnabledGlobally : EnablementState.DisabledGlobally);
					else throw new Error('The selected extension is no longer available.');
					pluginDrafts.delete(id); applied++; pluginApplied++;
				} catch (error) { failed++; message = `${draft.extension?.displayName || draft.uri?.fsPath || id}: ${String(error)}`; }
			}
			for (const [id, draft] of [...keybindingDrafts]) {
				try {
					if (draft.kind === 'add') await keybindingEditing.addKeybinding(draft.item, draft.key!.trim(), draft.when);
					else if (draft.kind === 'edit') await keybindingEditing.editKeybinding(draft.item, draft.key!.trim(), draft.when);
					else if (draft.kind === 'remove') await keybindingEditing.removeKeybinding(draft.item);
					else await keybindingEditing.resetKeybinding(draft.item);
					keybindingDrafts.delete(id); applied++;
				} catch (error) { failed++; message = `${draft.item.command}: ${String(error)}`; }
			}
			if (pluginApplied) {
				try { installed = await extensions.queryLocal(); }
				catch (error) { message = `Extensions changed, but the list could not refresh: ${String(error)}`; failed++; }
			}
			busy = false;
			if (!failed) message = applied ? `${applied} changes applied.` : '';
			else if (applied) message = `${applied} changes applied; ${failed} failed. ${message}`;
			if (!closed) { renderPage(); updateFooter(); }
			return failed === 0;
		};
		search.addEventListener('input', renderNavigation);
		closeButton.addEventListener('click', finish); cancel.addEventListener('click', finish);
		apply.addEventListener('click', () => { void applyChanges(); });
		ok.addEventListener('click', () => { void applyChanges().then(success => { if (success) finish(); }); });
		restart.addEventListener('click', () => {
			if (busy || hasPending()) return;
			const action = runtimeAction();
			if (action === 'reloadWindow') void this.commands.executeCommand('workbench.action.reloadWindow');
			else if (action === 'restartExtensions') void extensions.updateRunningExtensions();
		});
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') { event.preventDefault(); finish(); }
			if (event.key === 'Tab') {
				const focusable = [search, ...Array.from(tree.querySelectorAll<HTMLElement>('button')),
					...Array.from(content.querySelectorAll<HTMLElement>('button, input, select')),
					restart, cancel, apply, ok, closeButton].filter(element =>
					!(element as HTMLButtonElement).disabled && !element.hidden);
				const first = focusable[0], last = focusable[focusable.length - 1];
				if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
				else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
			}
		});
		renderNavigation(); updateFooter(); (initialSettingFocus || search).focus();
		if (selectedPage === 'file-colors') void loadFileColorScopes();
		void refreshInstalled();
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

	private activeToolWindowAt(part: ToolWindowPart): { id: string; label: string; kind: 'view' | 'container' } | undefined {
		if (!this.layout.isVisible(part)) return undefined;
		const compositeId = this.visibleCompositeId(part) ?? this.views.getVisibleViewContainer(toolWindowLocations[part])?.id;
		if (!compositeId) return undefined;
		const containerTarget = this.toolWindowTargets.get(compositeId);
		if (containerTarget?.kind === 'container') return { id: compositeId, ...containerTarget };
		const candidates = [...this.toolWindowTargets].filter(([id, target]) =>
			target.kind === 'view' && this.views.isViewVisible(id) &&
			this.descriptors.getViewContainerByViewId(id)?.id === compositeId);
		const focused = this.views.getFocusedView()?.id;
		const selected = candidates.find(([id]) => id === focused) ?? (candidates.length === 1 ? candidates[0] : undefined);
		return selected ? { id: selected[0], ...selected[1] } : undefined;
	}

	private availableProjectViews(): readonly { id: string; label: string }[] {
		return [...projectViews, ...this.projectScopes];
	}

	private async openProjectScopesDialog(): Promise<void> {
		if (this.closeDialog || this.disposed || this.currentMode() !== 'java') return;
		let initial: { scopes?: { id: string; name: string; include: string[]; exclude: string[] }[] };
		try { initial = await this.commands.executeCommand('rocketbrain.project.scopeState') ?? {}; }
		catch (error) { this.notifications.error(error); return; }
		if (this.closeDialog || this.disposed || this.currentMode() !== 'java') return;
		const scopes = (initial.scopes ?? []).map(scope => ({
			id: scope.id, name: scope.name, include: [...scope.include], exclude: [...scope.exclude]
		}));
		let selected = scopes[0]?.id, busy = false;
		const document = this.root.ownerDocument;
		const previous = document.activeElement as HTMLElement | null;
		const backdrop = this.element('div', 'rb-clone-backdrop rb-scopes-backdrop');
		const dialog = this.element('div', 'rb-clone-dialog rb-scopes-dialog');
		dialog.setAttribute('role', 'dialog');
		dialog.setAttribute('aria-modal', 'true');
		dialog.setAttribute('aria-label', 'Scopes');
		const header = this.element('div', 'rb-clone-header');
		const title = this.element('h2', 'rb-clone-title'); title.textContent = 'Scopes';
		const closeButton = this.element('button', 'rb-clone-close');
		closeButton.type = 'button'; closeButton.textContent = '×'; closeButton.setAttribute('aria-label', 'Close');
		header.append(title, closeButton);
		const body = this.element('div', 'rb-clone-body');
		const sidebar = this.element('nav', 'rb-scopes-list');
		sidebar.setAttribute('aria-label', 'Scopes');
		const editor = this.element('div', 'rb-scopes-editor');
		body.append(sidebar, editor);
		const footer = this.element('div', 'rb-clone-footer');
		const status = this.element('div', 'rb-clone-status');
		status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
		const actions = this.element('div', 'rb-clone-actions');
		footer.append(status, actions);
		dialog.append(header, body, footer); backdrop.append(dialog); this.root.append(backdrop);
		let closed = false;
		const finish = () => {
			if (closed) return;
			closed = true; this.closeDialog = undefined; backdrop.remove(); previous?.focus?.();
		};
		this.closeDialog = finish;
		closeButton.addEventListener('click', finish);
		dialog.addEventListener('keydown', event => {
			if (event.key !== 'Escape') return;
			event.preventDefault(); event.stopPropagation(); finish();
		});
		const button = (label: string, click: () => void, primary = false) => {
			const control = this.element('button', 'rb-clone-button' + (primary ? ' rb-clone-primary' : ''));
			control.type = 'button'; control.textContent = label; control.addEventListener('click', click);
			return control;
		};
		const field = (label: string, value: string, change: (value: string) => void, multiline = false) => {
			const row = this.element('label', 'rb-scopes-field');
			const caption = this.element('span', 'rb-scopes-caption'); caption.textContent = label;
			const control = multiline ? this.element('textarea', 'rb-scopes-input rb-scopes-patterns')
				: this.element('input', 'rb-scopes-input');
			control.setAttribute('aria-label', label); control.value = value;
			control.addEventListener('input', () => change(control.value));
			row.append(caption, control); return row;
		};
		const split = (value: string) => value.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
		const render = () => {
			sidebar.replaceChildren(); editor.replaceChildren(); actions.replaceChildren();
			const current = scopes.find(scope => scope.id === selected);
			for (const scope of scopes) {
				const row = button(scope.name || 'Untitled Scope', () => { selected = scope.id; render(); });
				row.className = 'rb-scopes-list-item' + (selected === scope.id ? ' rb-scopes-selected' : '');
				row.setAttribute('aria-current', String(selected === scope.id)); sidebar.append(row);
			}
			const add = button('Add Scope', () => {
				if (scopes.length >= 20) { status.textContent = 'A maximum of twenty scopes is supported.'; return; }
				let number = 1;
				while (scopes.some(scope => scope.name === `New Scope ${number}`)) number++;
				let id: string;
				do { id = `scope:${Math.random().toString(36).slice(2, 14)}`; }
				while (scopes.some(scope => scope.id === id));
				scopes.push({ id, name: `New Scope ${number}`, include: ['file://*'], exclude: [] });
				selected = id; status.textContent = ''; render();
			});
			add.className = 'rb-scopes-add'; sidebar.append(add);
			if (current) {
				editor.append(field('Name', current.name, value => { current.name = value; }),
					field('Include patterns', current.include.join('\n'), value => { current.include = split(value); }, true),
					field('Exclude patterns', current.exclude.join('\n'), value => { current.exclude = split(value); }, true));
				const help = this.element('p', 'rb-scopes-help');
				help.textContent = 'Use project-relative file: paths. file:src/* includes direct files; file:src//* includes nested files. One pattern per line.';
				editor.append(help, button('Remove Scope', () => {
					const index = scopes.findIndex(scope => scope.id === selected);
					if (index >= 0) scopes.splice(index, 1);
					selected = scopes[Math.min(index, scopes.length - 1)]?.id;
					status.textContent = ''; render();
				}));
			} else {
				const empty = this.element('p', 'rb-scopes-help');
				empty.textContent = 'Add a scope to filter the Project tree by its files.'; editor.append(empty);
			}
			actions.append(button('Cancel', finish), button('Apply', () => {
				if (busy) return;
				busy = true; status.textContent = 'Saving scopes…';
				void this.commands.executeCommand<{ scopes: unknown[] } | null>('rocketbrain.project.saveScopes', scopes)
					.then(result => {
						if (closed) return;
						if (!result?.scopes) { status.textContent = 'The scopes were not saved. Check the Project error and try again.'; return; }
						this.projectScopesChanged((result.scopes as typeof scopes).map(scope =>
							({ id: scope.id, label: scope.name })));
						finish();
					}).catch(error => { if (!closed) status.textContent = error instanceof Error ? error.message : String(error); })
					.finally(() => { busy = false; });
			}, true));
		};
		render();
	}

	private projectScopesChanged(value: unknown): boolean {
		if (!Array.isArray(value) || value.length > 20) return false;
		const scopes: { id: string; label: string }[] = [];
		const ids = new Set<string>(), names = new Set<string>();
		for (const row of value) {
			const label = typeof row?.label === 'string' ? row.label : row?.name;
			const normalized = typeof label === 'string' ? label.trim() : '';
			if (typeof row?.id !== 'string' || !/^scope:[a-z0-9-]{1,64}$/.test(row.id) ||
				!normalized || normalized.length > 80 || ids.has(row.id) ||
				names.has(normalized.toLocaleLowerCase())) return false;
			ids.add(row.id); names.add(normalized.toLocaleLowerCase());
			scopes.push({ id: row.id, label: normalized });
		}
		this.projectScopes = scopes;
		if (!this.availableProjectViews().some(view => view.id === this.projectViewId)) this.projectViewId = 'projectFiles';
		this.closeProjectViewList?.();
		this.updateToolWindowHeaders();
		const detachedHeader = this.projectDetachedHost?.root.firstElementChild as HTMLElement | null;
		if (detachedHeader) this.renderProjectViewSwitcher(detachedHeader, true);
		void this.commands.executeCommand<string>('rocketbrain.project.getView').then(id => {
			if (typeof id === 'string' && id !== this.projectViewId) this.projectViewChanged(id);
		}).catch(() => {});
		return true;
	}

	private projectViewChanged(id: string): boolean {
		if (!this.availableProjectViews().some(view => view.id === id)) return false;
		this.closeProjectViewList?.();
		this.projectViewId = id as ProjectViewId;
		this.updateToolWindowHeaders();
		const detachedHeader = this.projectDetachedHost?.root.firstElementChild as HTMLElement | null;
		if (detachedHeader) this.renderProjectViewSwitcher(detachedHeader, true);
		return true;
	}

	private toggleProjectGroupTabs(): void {
		this.projectGroupTabs = !this.projectGroupTabs;
		this.projectGroupTabsContext.set(this.projectGroupTabs);
		try { this.layoutStorage?.setItem(projectGroupTabsStorageKey, String(this.projectGroupTabs)); }
		catch { /* A session without writable profile storage still changes its visible header. */ }
		this.closeProjectViewList?.();
		this.projectViewChanged(this.projectViewId);
	}

	private renderProjectViewSwitcher(header: HTMLElement, visible: boolean): void {
		let switcher = header.querySelector<HTMLElement>(':scope > .rb-project-view-switcher');
		if (!visible && !switcher) return;
		if (!switcher) {
			switcher = this.element('div', 'rb-project-view-switcher');
			switcher.setAttribute('aria-label', 'Project views');
			const selector = this.element('button', 'rb-project-view-selector');
			selector.type = 'button';
			selector.setAttribute('aria-haspopup', 'menu');
			selector.addEventListener('click', event => {
				event?.stopPropagation?.();
				this.showProjectViewList(selector);
			});
			const tabs = this.element('div', 'rb-project-view-tabs');
			tabs.setAttribute('role', 'tablist');
			tabs.setAttribute('aria-label', 'Project views');
			switcher.append(selector, tabs);
			header.append(switcher);
		}
		header.classList.toggle('rb-project-view-header', visible);
		switcher.hidden = !visible;
		const selector = switcher.children[0] as HTMLButtonElement;
		const tabs = switcher.children[1] as HTMLElement;
		const views = this.availableProjectViews();
		if (tabs.children.length !== views.length || views.some((view, index) =>
			(tabs.children[index] as HTMLElement | undefined)?.dataset.viewId !== view.id ||
			(tabs.children[index] as HTMLElement | undefined)?.textContent !== view.label)) {
			tabs.replaceChildren();
			for (const view of views) {
				const tab = this.element('button', 'rb-project-view-tab');
				tab.type = 'button';
				tab.textContent = view.label;
				tab.dataset.viewId = view.id;
				tab.setAttribute('role', 'tab');
				tab.setAttribute('aria-label', view.label);
				tab.addEventListener('click', event => {
					event?.stopPropagation?.();
					void this.selectProjectView(view.id);
				});
				tabs.append(tab);
			}
		}
		selector.hidden = !this.projectGroupTabs;
		tabs.hidden = this.projectGroupTabs;
		const active = views.find(view => view.id === this.projectViewId) ?? views[0];
		selector.textContent = active.label;
		selector.setAttribute('aria-label', `Project view: ${active.label}`);
		for (const [index, tab] of Array.from(tabs.children).entries()) {
			tab.setAttribute('aria-selected', String(views[index].id === this.projectViewId));
			(tab as HTMLButtonElement).tabIndex = views[index].id === this.projectViewId ? 0 : -1;
		}
	}

	private async selectProjectView(id: ProjectViewId): Promise<void> {
		try {
			const selected = await this.commands.executeCommand<string | null>('rocketbrain.project.selectView', id);
			if (selected === id) this.projectViewChanged(id);
		} catch (error) { this.notifications.error(error); }
	}

	private showProjectViewList(anchor?: HTMLElement): boolean {
		if (this.currentMode() !== 'java') return false;
		if (!anchor && this.projectGroupTabs) return false;
		if (this.closeProjectViewList) { this.closeProjectViewList(); return true; }
		this.closeToolWindowMenu?.();
		if (!anchor) {
			const detachedHeader = this.projectDetachedHost?.root.firstElementChild as HTMLElement | null;
			const nativeHeader = [...this.toolWindowHeaderButtons].find(([part]) =>
				this.activeToolWindowAt(part)?.id === projectContainer)?.[1].parentElement;
			const switcher = (detachedHeader ?? nativeHeader)?.querySelector<HTMLElement>(':scope > .rb-project-view-switcher');
			const tabs = switcher?.children[1] as HTMLElement | undefined;
			anchor = Array.from(tabs?.children ?? []).find((tab, index) =>
				this.availableProjectViews()[index]?.id === this.projectViewId) as HTMLElement | undefined;
		}
		if (!anchor) return false;
		this.closeProjectViewList?.();
		const document = anchor.ownerDocument;
		const window = document.defaultView!;
		const host = this.projectDetachedHost?.auxiliary?.container ?? this.root;
		const menu = this.element('div', 'rb-project-view-list');
		menu.setAttribute('role', 'menu');
		menu.setAttribute('aria-label', 'Project views');
		const close = () => {
			menu.remove();
			document.removeEventListener('pointerdown', outside, true);
			document.removeEventListener('keydown', keydown, true);
			if (this.closeProjectViewList === close) this.closeProjectViewList = undefined;
		};
		const outside = (event: PointerEvent) => { if (!menu.contains(event.target as Node)) close(); };
		const keydown = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault(); event.stopPropagation(); close(); anchor?.focus();
		};
		for (const view of this.availableProjectViews()) {
			const item = this.element('button', 'rb-project-view-list-item');
			item.type = 'button';
			item.textContent = view.label;
			item.setAttribute('role', 'menuitemradio');
			item.setAttribute('aria-checked', String(view.id === this.projectViewId));
			item.addEventListener('click', () => { close(); void this.selectProjectView(view.id); });
			menu.append(item);
		}
		const rect = anchor.getBoundingClientRect();
		menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 180))}px`;
		menu.style.top = `${Math.max(8, Math.min(rect.bottom, window.innerHeight - 150))}px`;
		host.append(menu);
		document.addEventListener('pointerdown', outside, true);
		document.addEventListener('keydown', keydown, true);
		this.closeProjectViewList = close;
		(menu.firstElementChild as HTMLElement | null)?.focus();
		return true;
	}

	private installToolWindowHeaders(): void {
		const window = this.root.ownerDocument.defaultView!;
		for (const part of toolWindowParts) {
			const title = this.layout.getContainer(window, part)?.querySelector<HTMLElement>(':scope > .composite.title');
			if (!title) continue;
			let button = this.toolWindowHeaderButtons.get(part);
			if (button?.parentElement === title) continue;
			button = this.element('button', 'rb-tool-header-options codicon codicon-ellipsis');
			button.type = 'button';
			button.textContent = '';
			button.setAttribute('aria-haspopup', 'menu');
			const open = (point?: { x: number; y: number }) => {
				const target = this.activeToolWindowAt(part);
				if (target) this.showToolWindowContextMenu(button!, target.label, target.id, target.kind, point);
			};
			const click = (event: MouseEvent) => { event?.stopPropagation?.(); open(); };
			const context = (event: MouseEvent) => {
				const target = event.target as HTMLElement | null;
				if (target !== title && target !== button &&
					!title.querySelector('.title-label')?.contains(target)) return;
				if (!this.activeToolWindowAt(part)) return;
				event.preventDefault();
				event.stopImmediatePropagation();
				open({ x: event.clientX, y: event.clientY });
			};
			button.addEventListener('click', click);
			title.addEventListener('contextmenu', context, true);
			title.append(button);
			this.toolWindowHeaderButtons.set(part, button);
			this.disposables.add({ dispose: () => {
				button!.removeEventListener('click', click);
				title.removeEventListener('contextmenu', context, true);
				button!.remove();
			} });
		}
	}

	private updateToolWindowHeaders(): void {
		this.installToolWindowHeaders();
		const window = this.root.ownerDocument.defaultView!;
		for (const [part, button] of this.toolWindowHeaderButtons) {
			const target = this.activeToolWindowAt(part);
			const host = this.layout.getContainer(window, part);
			if (button.parentElement) this.renderProjectViewSwitcher(button.parentElement,
				this.currentMode() === 'java' && target?.id === projectContainer);
			const databaseExplorer = this.currentMode() === 'database' && target?.id === databaseContainer;
			host?.classList.toggle('rb-single-database-explorer', databaseExplorer);
			for (const header of host?.querySelectorAll<HTMLElement>('.monaco-pane-view .pane-header') ?? []) {
				const name = header.querySelector<HTMLElement>('.title')?.textContent?.trim();
				header.classList.toggle('rb-database-explorer-header', databaseExplorer && name === 'Database Explorer');
				header.classList.toggle('rb-database-explorer-toolbar-hidden',
					databaseExplorer && name === 'Database Explorer' && !this.databaseExplorerToolbarVisible);
			}
			button.hidden = !target;
			if (target) {
				button.title = `Options for ${target.label}`;
				button.setAttribute('aria-label', `Options for ${target.label}`);
			}
		}
		if (this.currentMode() !== 'java' ||
			(!this.projectDetachedHost && ![...this.toolWindowHeaderButtons].some(([part]) =>
				this.activeToolWindowAt(part)?.id === projectContainer))) this.closeProjectViewList?.();
		this.updateDatabaseQuickStart();
	}

	private registerToolWindowDrag(button: HTMLButtonElement, target: { id: string; kind: 'view' | 'container' }): void {
		button.draggable = true;
		let closeOverlay: (() => void) | undefined;
		const dragStart = (event: DragEvent) => {
			if (!event.dataTransfer) return;
			this.closeToolWindowDrag?.();
			this.draggingToolWindow = target.id;
			event.dataTransfer.effectAllowed = 'move';
			event.dataTransfer.setData('application/x-rocketbrain-tool-window', target.id);
			const overlay = this.element('div', 'rb-tool-drop-overlay');
			overlay.setAttribute('aria-hidden', 'true');
			const keydown = (key: KeyboardEvent) => { if (key.key === 'Escape') closeOverlay?.(); };
			closeOverlay = () => {
				overlay.remove();
				this.root.ownerDocument.removeEventListener('keydown', keydown, true);
				if (this.closeToolWindowDrag === closeOverlay) this.closeToolWindowDrag = undefined;
				if (this.draggingToolWindow === target.id) this.draggingToolWindow = undefined;
				closeOverlay = undefined;
			};
			this.closeToolWindowDrag = closeOverlay;
			for (const destination of ['left', 'right', 'top', 'bottom'] as const) {
				const zone = this.element('div', `rb-tool-drop-target rb-tool-drop-${destination}`);
				zone.textContent = destination[0].toUpperCase() + destination.slice(1);
				zone.addEventListener('dragover', drag => {
					drag.preventDefault();
					drag.stopPropagation();
					if (drag.dataTransfer) drag.dataTransfer.dropEffect = 'move';
				});
				zone.addEventListener('drop', drag => {
					drag.preventDefault();
					drag.stopPropagation();
					closeOverlay?.();
					void this.moveToolWindow(target.id, target.kind, destination)
						.catch(error => this.notifications.error(error));
				});
				overlay.append(zone);
			}
			this.root.append(overlay);
			this.root.ownerDocument.addEventListener('keydown', keydown, true);
		};
		const dragEnd = () => closeOverlay?.();
		button.addEventListener('dragstart', dragStart);
		button.addEventListener('dragend', dragEnd);
		this.disposables.add({ dispose: () => {
			closeOverlay?.();
			button.removeEventListener('dragstart', dragStart);
			button.removeEventListener('dragend', dragEnd);
		} });
	}

	private showToolWindowContextMenu(button: HTMLButtonElement, label: string, id: string,
		kind: 'view' | 'container', point?: { x: number; y: number }, unpin?: () => void): void {
		this.closeProjectViewList?.();
		this.closeToolWindowMenu?.();
		const document = button.ownerDocument;
		const window = document.defaultView!;
		const menuHost = document === this.root.ownerDocument ? this.root
			: this.projectDetachedHost?.auxiliary?.container ?? this.databaseDetachedHost?.auxiliary?.container ??
				this.runDetachedHost?.auxiliary?.container ?? document.body;
		const menu = this.element('div', 'rb-tool-window-context-menu');
		menu.setAttribute('role', 'menu');
		menu.setAttribute('aria-label', `${label} tool window`);
		const moveRow = this.element('div', 'rb-tool-window-context-parent');
		const move = this.element('button', 'rb-tool-window-context-item');
		move.type = 'button';
		move.textContent = 'Move to';
		move.setAttribute('role', 'menuitem');
		move.setAttribute('aria-haspopup', 'menu');
		move.setAttribute('aria-expanded', 'false');
		const submenu = this.element('div', 'rb-tool-window-context-submenu');
		submenu.setAttribute('role', 'menu');
		submenu.setAttribute('aria-label', 'Move to');
		submenu.hidden = true;
		let viewMode: HTMLButtonElement | undefined;
		let viewModeSubmenu: HTMLElement | undefined;
		let resize: HTMLButtonElement | undefined;
		let resizeSubmenu: HTMLElement | undefined;
		const projectSubmenus = new Map<ProjectOptionGroup, { button: HTMLButtonElement; submenu: HTMLElement }>();
		let projectSnapshot: ProjectOptionSnapshot | undefined;
		let projectOptionPending = false;
		const close = () => {
			menu.remove();
			document.removeEventListener('pointerdown', outside, true);
			document.removeEventListener('focusin', focusOutside, true);
			document.removeEventListener('keydown', keydown, true);
			if (this.closeToolWindowMenu === close) this.closeToolWindowMenu = undefined;
		};
		const openSubmenu = (selected: 'move' | 'viewMode' | 'resize' | ProjectOptionGroup) => {
			submenu.hidden = selected !== 'move';
			move.setAttribute('aria-expanded', String(selected === 'move'));
			for (const [group, entry] of projectSubmenus) {
				entry.submenu.hidden = selected !== group;
				entry.button.setAttribute('aria-expanded', String(selected === group));
			}
			if (viewMode && viewModeSubmenu) {
				viewModeSubmenu.hidden = selected !== 'viewMode';
				viewMode.setAttribute('aria-expanded', String(selected === 'viewMode'));
			}
			if (resize && resizeSubmenu) {
				resizeSubmenu.hidden = selected !== 'resize';
				resize.setAttribute('aria-expanded', String(selected === 'resize'));
			}
		};
		const closeSubmenus = () => {
			submenu.hidden = true;
			move.setAttribute('aria-expanded', 'false');
			for (const entry of projectSubmenus.values()) {
				entry.submenu.hidden = true;
				entry.button.setAttribute('aria-expanded', 'false');
			}
			if (viewMode && viewModeSubmenu) {
				viewModeSubmenu.hidden = true;
				viewMode.setAttribute('aria-expanded', 'false');
			}
			if (resize && resizeSubmenu) {
				resizeSubmenu.hidden = true;
				resize.setAttribute('aria-expanded', 'false');
			}
		};
		const menuItems = (container: HTMLElement): HTMLElement[] => Array.from(container.children)
			.map(child => child.getAttribute('role')?.startsWith('menuitem') ? child : child.firstElementChild)
			.filter((item): item is HTMLElement => !!item &&
				!!item.getAttribute('role')?.startsWith('menuitem') && !(item as HTMLButtonElement).disabled);
		const outside = (event: PointerEvent) => {
			if (!menu.contains(event.target as Node)) close();
		};
		const focusOutside = (event: FocusEvent) => {
			if (!menu.contains(event.target as Node)) close();
		};
		const keydown = (event: KeyboardEvent) => {
			const focused = document.activeElement;
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				const projectParent = [...projectSubmenus.values()]
					.find(entry => !entry.submenu.hidden && entry.submenu.contains(focused))?.button;
				const parent = projectParent ?? (!submenu.hidden && submenu.contains(focused) ? move
					: viewMode && viewModeSubmenu && !viewModeSubmenu.hidden && viewModeSubmenu.contains(focused) ? viewMode
						: resize && resizeSubmenu && !resizeSubmenu.hidden && resizeSubmenu.contains(focused) ? resize : undefined);
				if (parent) { closeSubmenus(); parent.focus(); }
				else { close(); button.focus(); }
			} else if (!focused || !menu.contains(focused)) {
				return;
			} else if (event.key === 'ArrowRight' &&
				(focused === move || focused === viewMode || focused === resize ||
					[...projectSubmenus.values()].some(entry => entry.button === focused))) {
				event.preventDefault();
				event.stopPropagation();
				const projectGroup = [...projectSubmenus].find(([, entry]) => entry.button === focused)?.[0];
				const selected = projectGroup ?? (focused === viewMode ? 'viewMode'
					: focused === resize ? 'resize' : 'move');
				openSubmenu(selected);
				menuItems(projectGroup ? projectSubmenus.get(projectGroup)!.submenu
					: selected === 'viewMode' ? viewModeSubmenu! : selected === 'resize' ? resizeSubmenu! : submenu)[0]?.focus();
			} else if (event.key === 'ArrowLeft' &&
				(submenu.contains(focused) || viewModeSubmenu?.contains(focused) || resizeSubmenu?.contains(focused) ||
					[...projectSubmenus.values()].some(entry => entry.submenu.contains(focused)))) {
				event.preventDefault();
				event.stopPropagation();
				const projectParent = [...projectSubmenus.values()].find(entry => entry.submenu.contains(focused))?.button;
				const parent = projectParent ?? (submenu.contains(focused) ? move
					: viewModeSubmenu?.contains(focused) ? viewMode : resize);
				closeSubmenus();
				parent?.focus();
			} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp' ||
				event.key === 'Home' || event.key === 'End') {
				const projectContainer = [...projectSubmenus.values()].find(entry =>
					!entry.submenu.hidden && entry.submenu.contains(focused))?.submenu;
				const container = projectContainer ?? (!submenu.hidden && submenu.contains(focused) ? submenu
					: viewModeSubmenu && !viewModeSubmenu.hidden && viewModeSubmenu.contains(focused) ? viewModeSubmenu
						: resizeSubmenu && !resizeSubmenu.hidden && resizeSubmenu.contains(focused) ? resizeSubmenu : menu);
				const items = menuItems(container);
				const index = items.indexOf(focused as HTMLElement);
				if (index < 0 || !items.length) return;
				event.preventDefault();
				event.stopPropagation();
				const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
					: (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
				if (container === menu) closeSubmenus();
				items[next].focus();
			} else if (event.key === 'Enter' || event.key === ' ') {
				const item = focused as HTMLButtonElement;
				if (!item.getAttribute('role')?.startsWith('menuitem') || item.disabled) return;
				event.preventDefault();
				event.stopPropagation();
				item.click();
			}
		};
		const renderProjectOptions = (snapshot: ProjectOptionSnapshot,
			focusChoice?: { group: ProjectOptionGroup; id: string }): boolean => {
			if (!snapshot || typeof snapshot.viewMode !== 'string' || !snapshot.groups ||
				![...projectSubmenus.keys()].every(group => Array.isArray(snapshot.groups[group]))) return false;
			projectSnapshot = snapshot;
			for (const [group, entry] of projectSubmenus) {
				const items: HTMLButtonElement[] = [];
				for (const option of snapshot.groups[group]) {
					if (!option || typeof option.id !== 'string' || typeof option.label !== 'string' ||
						(option.kind !== 'checkbox' && option.kind !== 'radio') ||
						typeof option.checked !== 'boolean' || typeof option.enabled !== 'boolean') continue;
					const item = this.element('button', 'rb-tool-window-context-item');
					item.type = 'button'; item.textContent = option.label;
					item.dataset.projectOptionId = option.id;
					item.setAttribute('role', option.kind === 'radio' ? 'menuitemradio' : 'menuitemcheckbox');
					item.setAttribute('aria-checked', String(option.checked));
					item.disabled = !option.enabled;
					item.addEventListener('click', () => {
						if (projectOptionPending || item.disabled || !projectSnapshot) return;
						projectOptionPending = true;
						void this.commands.executeCommand<ProjectOptionSnapshot>('rocketbrain.project.applyOption', {
							group, id: option.id, expectedViewMode: projectSnapshot.viewMode,
							expectedChecked: option.checked
						}).then(next => {
							projectOptionPending = false;
							if (this.closeToolWindowMenu !== close) return;
							if (!next || !renderProjectOptions(next, { group, id: option.id })) {
								close(); button.focus(); return;
							}
							openSubmenu(group);
						}).catch(error => {
							projectOptionPending = false;
							if (this.closeToolWindowMenu === close) this.notifications.error(error);
						});
					});
					items.push(item);
				}
				entry.submenu.replaceChildren(...items);
			}
			if (focusChoice) {
				const entry = projectSubmenus.get(focusChoice.group);
				const item = entry && Array.from(entry.submenu.children).find(child =>
					(child as HTMLElement).dataset.projectOptionId === focusChoice.id) as HTMLElement | undefined;
				(item && !(item as HTMLButtonElement).disabled ? item : entry?.button)?.focus();
			} else {
				const entry = [...projectSubmenus.values()].find(value =>
					!value.submenu.hidden && document.activeElement === value.button);
				if (entry) menuItems(entry.submenu)[0]?.focus();
			}
			return true;
		};
		const showProjectOptionsUnavailable = () => {
			for (const entry of projectSubmenus.values()) {
				const unavailable = this.element('button', 'rb-tool-window-context-item');
				unavailable.type = 'button'; unavailable.textContent = 'Project options unavailable';
				unavailable.disabled = true; unavailable.setAttribute('role', 'menuitem');
				entry.submenu.replaceChildren(unavailable);
			}
		};
		move.addEventListener('click', () => openSubmenu('move'));
		move.addEventListener('mouseenter', () => openSubmenu('move'));
		moveRow.append(move, submenu);
		if (kind === 'container' && id === projectContainer && this.currentMode() === 'java') {
			for (const [title, group] of [
				['Behavior', 'behavior'], ['Appearance', 'appearance'], ['Sort By', 'sortBy']
			] as const) {
				const row = this.element('div', 'rb-tool-window-context-parent');
				const item = this.element('button', 'rb-tool-window-context-item');
				item.type = 'button';
				item.textContent = title;
				item.setAttribute('role', 'menuitem');
				item.setAttribute('aria-haspopup', 'menu');
				item.setAttribute('aria-expanded', 'false');
				const optionMenu = this.element('div', 'rb-tool-window-context-submenu rb-project-option-submenu');
				optionMenu.setAttribute('role', 'menu');
				optionMenu.setAttribute('aria-label', title);
				optionMenu.hidden = true;
				const loading = this.element('button', 'rb-tool-window-context-item');
				loading.type = 'button'; loading.textContent = 'Loading…'; loading.disabled = true;
				loading.setAttribute('role', 'menuitem');
				optionMenu.append(loading);
				item.addEventListener('click', () => openSubmenu(group));
				item.addEventListener('mouseenter', () => openSubmenu(group));
				projectSubmenus.set(group, { button: item, submenu: optionMenu });
				row.append(item, optionMenu);
				menu.append(row);
			}
			const editScopes = this.element('button', 'rb-tool-window-context-item');
			editScopes.type = 'button'; editScopes.textContent = 'Edit Scopes';
			editScopes.setAttribute('role', 'menuitem');
			editScopes.addEventListener('click', () => { close(); void this.openProjectScopesDialog(); });
			menu.append(editScopes);
			const search = this.element('button', 'rb-tool-window-context-item');
			search.type = 'button';
			search.textContent = 'Speed Search';
			search.setAttribute('role', 'menuitem');
			search.addEventListener('click', () => {
				close();
				void this.focusProjectToolWindow()
					.then(() => this.commands.executeCommand('list.find'))
					.catch(error => this.notifications.error(error));
			});
			menu.append(search);
			const row = this.element('div', 'rb-tool-window-context-parent');
			const groupTabs = this.element('button', 'rb-tool-window-context-item');
			groupTabs.type = 'button';
			groupTabs.textContent = 'Group Tabs';
			groupTabs.setAttribute('role', 'menuitemcheckbox');
			groupTabs.setAttribute('aria-checked', String(this.projectGroupTabs));
			groupTabs.addEventListener('click', () => {
				this.toggleProjectGroupTabs();
				this.finishCheckedMenuItem(groupTabs, this.projectGroupTabs, close);
			});
			row.append(groupTabs);
			menu.append(row);
		}
		if (kind === 'container' && id === databaseContainer && this.currentMode() === 'database') {
			const showToolbar = this.element('button', 'rb-tool-window-context-item');
			showToolbar.type = 'button'; showToolbar.textContent = 'Show Toolbar';
			showToolbar.setAttribute('role', 'menuitemcheckbox');
			showToolbar.setAttribute('aria-checked', String(this.databaseExplorerToolbarVisible));
			showToolbar.addEventListener('click', () => {
				this.databaseExplorerToolbarVisible = !this.databaseExplorerToolbarVisible;
				try { this.layoutStorage?.setItem('rocketbrain.workbench.databaseExplorerToolbarVisible',
					String(this.databaseExplorerToolbarVisible)); }
				catch { /* Keep the current window choice. */ }
				this.updateToolWindowHeaders();
				this.finishCheckedMenuItem(showToolbar, this.databaseExplorerToolbarVisible, close);
			});
			menu.append(showToolbar);
		}
		if (kind === 'container' && ((id === projectContainer && this.currentMode() === 'java') ||
			(id === javaRunContainer && this.currentMode() === 'java') ||
			(id === databaseContainer && this.currentMode() === 'database') ||
			(id === resultsContainer && this.currentMode() === 'database'))) {
			const row = this.element('div', 'rb-tool-window-context-parent');
			viewMode = this.element('button', 'rb-tool-window-context-item');
			viewMode.type = 'button';
			viewMode.textContent = 'View Mode';
			viewMode.setAttribute('role', 'menuitem');
			viewMode.setAttribute('aria-haspopup', 'menu');
			viewMode.setAttribute('aria-expanded', 'false');
			viewModeSubmenu = this.element('div', 'rb-tool-window-context-submenu');
			viewModeSubmenu.setAttribute('role', 'menu');
			viewModeSubmenu.setAttribute('aria-label', 'View Mode');
			viewModeSubmenu.hidden = true;
			viewMode.addEventListener('click', () => openSubmenu('viewMode'));
			viewMode.addEventListener('mouseenter', () => openSubmenu('viewMode'));
			for (const option of id === resultsContainer ?
				[{ id: 'dock-pinned', label: 'Dock Pinned' }, { id: 'window', label: 'Window' }] : projectToolWindowViewModes) {
				const item = this.element('button', 'rb-tool-window-context-item');
				item.type = 'button';
				item.textContent = option.label;
				item.setAttribute('role', 'menuitemradio');
				item.setAttribute('aria-checked', String((id === projectContainer ? this.projectToolWindowViewMode
					: id === databaseContainer ? this.databaseToolWindowViewMode
						: id === resultsContainer ? this.resultToolWindowViewMode() : this.runToolWindowViewMode) === option.id));
				item.addEventListener('click', () => {
					if (item.disabled) return;
					close();
					const change = id === projectContainer ? this.setProjectToolWindowViewMode(option.id)
						: id === databaseContainer ? this.setDatabaseToolWindowViewMode(option.id)
							: id === resultsContainer ? this.setResultToolWindowViewMode(option.id as 'dock-pinned' | 'window')
								: this.setRunToolWindowViewMode(option.id);
					void change.catch(error => this.notifications.error(error));
				});
				viewModeSubmenu.append(item);
			}
			row.append(viewMode, viewModeSubmenu);
			menu.append(row);
		}
		for (const destination of ['left', 'right', 'top', 'bottom'] as const) {
			const item = this.element('button', 'rb-tool-window-context-item');
			const destinationLabel = destination[0].toUpperCase() + destination.slice(1);
			item.type = 'button';
			item.textContent = destinationLabel;
			item.setAttribute('role', 'menuitem');
			item.setAttribute('aria-label', destinationLabel);
			item.addEventListener('click', () => {
				close();
				void this.moveToolWindow(id, kind, destination).catch(error => this.notifications.error(error));
			});
			submenu.append(item);
		}
		const hide = this.element('button', 'rb-tool-window-context-item');
		hide.type = 'button';
		hide.textContent = 'Hide';
		hide.setAttribute('role', 'menuitem');
		hide.setAttribute('aria-label', 'Hide');
		hide.disabled = !(id === projectContainer && this.projectDetachedHost) &&
			!(id === databaseContainer && this.databaseDetachedHost) &&
			!(id === javaRunContainer && this.runDetachedHost) &&
			!(kind === 'container' ? this.views.isViewContainerVisible(id) : this.views.isViewVisible(id));
		hide.addEventListener('click', () => {
			close();
			if (id === projectContainer && this.projectDetachedHost) {
				void this.hideProjectDetachedHost().catch(error => this.notifications.error(error));
				return;
			}
			if (id === databaseContainer && this.databaseDetachedHost) {
				void this.hideDatabaseDetachedHost().catch(error => this.notifications.error(error));
				return;
			}
			if (id === javaRunContainer && this.runDetachedHost) {
				void this.hideRunDetachedHost().catch(error => this.notifications.error(error));
				return;
			}
			if (kind === 'container') this.views.closeViewContainer(id);
			else this.views.closeView(id);
			this.rememberLayout('custom');
			this.captureModeLayout(this.currentMode());
			this.updateToolButtons();
		});
		menu.append(moveRow);
		if (kind === 'container' && id === projectContainer && this.currentMode() === 'java') {
			const row = this.element('div', 'rb-tool-window-context-parent');
			resize = this.element('button', 'rb-tool-window-context-item');
			resize.type = 'button';
			resize.textContent = 'Resize';
			resize.setAttribute('role', 'menuitem');
			resize.setAttribute('aria-haspopup', 'menu');
			resize.setAttribute('aria-expanded', 'false');
			resizeSubmenu = this.element('div', 'rb-tool-window-context-submenu');
			resizeSubmenu.setAttribute('role', 'menu');
			resizeSubmenu.setAttribute('aria-label', 'Resize');
			resizeSubmenu.hidden = true;
			const part = this.projectToolPart();
			const directions: readonly { direction: StretchDirection; label: string }[] = part === Parts.PANEL_PART
				? [{ direction: 'up', label: 'Stretch to Top' }, { direction: 'down', label: 'Stretch to Bottom' }]
				: [{ direction: 'left', label: 'Stretch to Left' }, { direction: 'right', label: 'Stretch to Right' }];
			resize.disabled = this.isProjectDetachedMode() || !part;
			resize.addEventListener('click', () => { if (!resize?.disabled) openSubmenu('resize'); });
			resize.addEventListener('mouseenter', () => { if (!resize?.disabled) openSubmenu('resize'); });
			for (const { direction, label: stretchLabel } of directions) {
				const item = this.element('button', 'rb-tool-window-context-item');
				item.type = 'button';
				item.textContent = stretchLabel;
				item.setAttribute('role', 'menuitem');
				item.addEventListener('click', () => {
					close();
					this.stretchTool(direction, part);
				});
				resizeSubmenu.append(item);
			}
			row.append(resize, resizeSubmenu);
			menu.append(row);
			const remove = this.element('button', 'rb-tool-window-context-item');
			remove.type = 'button';
			remove.textContent = 'Remove from Sidebar';
			remove.setAttribute('role', 'menuitem');
			remove.addEventListener('click', () => {
				close();
				void this.removeProjectFromSidebar().catch(error => this.notifications.error(error));
			});
			menu.append(remove);
			const help = this.element('button', 'rb-tool-window-context-item');
			help.type = 'button';
			help.textContent = 'Help';
			help.setAttribute('role', 'menuitem');
			help.addEventListener('click', () => {
				close();
				void this.commands.executeCommand('vscode.open', URI.parse('https://www.jetbrains.com/help/idea/project-tool-window.html'))
					.catch(error => this.notifications.error(error));
			});
			menu.append(help);
		}
		if (unpin) {
			const item = this.element('button', 'rb-tool-window-context-item');
			item.type = 'button';
			item.textContent = 'Unpin';
			item.setAttribute('role', 'menuitem');
			item.setAttribute('aria-label', 'Unpin');
			item.addEventListener('click', () => { close(); unpin(); });
			menu.append(item);
		}
		if (id !== projectContainer) menu.append(hide);
		const rect = button.getBoundingClientRect();
		const x = Math.max(8, Math.min(point?.x ?? rect.left, window.innerWidth - 188));
		const y = Math.max(8, Math.min(point?.y ?? rect.bottom, window.innerHeight - 180));
		menu.style.left = `${x}px`;
		menu.style.top = `${y}px`;
		menu.classList.toggle('rb-tool-window-context-flip', x + 320 > window.innerWidth);
		menuHost.append(menu);
		document.addEventListener('pointerdown', outside, true);
		document.addEventListener('focusin', focusOutside, true);
		document.addEventListener('keydown', keydown, true);
		this.closeToolWindowMenu = close;
		(menu.firstElementChild?.firstElementChild as HTMLElement | null)?.focus();
		if (projectSubmenus.size) {
			void this.commands.executeCommand<ProjectOptionSnapshot>('rocketbrain.project.optionState')
				.then(snapshot => {
					if (this.closeToolWindowMenu !== close || renderProjectOptions(snapshot)) return;
					showProjectOptionsUnavailable();
				}).catch(error => {
					if (this.closeToolWindowMenu === close) {
						showProjectOptionsUnavailable();
						this.notifications.error(error);
					}
				});
		}
	}

	private async moveToolWindow(id: string, kind: 'view' | 'container', destination: ToolWindowDestination): Promise<void> {
		const mode = this.currentMode();
		const leftIsPrimary = this.layout.getSideBarPosition() === Position.LEFT;
		const location = destination === 'top' || destination === 'bottom' ? ViewContainerLocation.Panel
			: destination === 'left' ? (leftIsPrimary ? ViewContainerLocation.Sidebar : ViewContainerLocation.AuxiliaryBar)
				: (leftIsPrimary ? ViewContainerLocation.AuxiliaryBar : ViewContainerLocation.Sidebar);
		if (kind === 'container') {
			const descriptor = this.descriptors.getViewContainerById(id);
			if (!descriptor) return;
			if (this.descriptors.getViewContainerLocation(descriptor) !== location) {
				this.descriptors.moveViewContainerToLocation(descriptor, location, undefined, 'rocketbrain-workbench-user');
			}
		} else {
			const descriptor = this.descriptors.getViewDescriptorById(id);
			if (!descriptor) return;
			if (this.descriptors.getViewLocationById(id) !== location) {
				this.descriptors.moveViewToLocation(descriptor, location, 'rocketbrain-workbench-user');
			}
		}
		if (destination === 'top' || destination === 'bottom') {
			this.layout.setPanelPosition(destination === 'top' ? Position.TOP : Position.BOTTOM);
		}
		await (kind === 'container' ? this.views.openViewContainer(id, true) : this.views.openView(id, true));
		if (id === projectContainer && this.projectDetachedHost?.mode === 'undock') {
			this.positionUndockProjectHost(this.projectDetachedHost.root);
			this.rehostProjectTree();
		}
		if (id === databaseContainer && this.databaseDetachedHost?.mode === 'undock') {
			this.positionUndockDatabaseHost(this.databaseDetachedHost.root);
			this.rehostDatabaseTree();
		}
		if (id === javaRunContainer && this.runDetachedHost?.mode === 'undock') {
			this.positionUndockRunHost(this.runDetachedHost.root);
		}
		if (this.currentMode() === mode) {
			this.rememberLayout('custom', mode);
			this.captureModeLayout(mode);
		}
		this.updateToolButtons();
	}

	private notificationFeedModel(): { notifications: {
		severity: number; message?: { raw?: string }; source?: string; close(): void;
	}[] } | undefined {
		const model = (this.notifications as INotificationService & { model?: unknown }).model;
		if (!model || typeof model !== 'object' || !('notifications' in model) ||
			!Array.isArray(model.notifications)) return undefined;
		return model as { notifications: {
			severity: number; message?: { raw?: string }; source?: string; close(): void;
		}[] };
	}

	private notificationsSnapshot(): { available: boolean; notifications: {
		id: number; severity: number; message: string; source: string;
	}[] } {
		const model = this.notificationFeedModel();
		if (!model) return { available: false, notifications: [] };
		const notifications = model.notifications.slice(0, 200).flatMap(item => {
			if (!item || typeof item !== 'object' || typeof item.message?.raw !== 'string') return [];
			let id = this.notificationFeedIds.get(item);
			if (id === undefined) {
				id = ++this.nextNotificationFeedId;
				this.notificationFeedIds.set(item, id);
			}
			return [{ id, severity: item.severity, message: item.message.raw.slice(0, 1000),
				source: typeof item.source === 'string' ? item.source.slice(0, 120) : '' }];
		});
		return { available: true, notifications };
	}

	private clearNotification(id: number): boolean {
		if (!Number.isSafeInteger(id) || id < 1) return false;
		const item = this.notificationFeedModel()?.notifications.find(item => this.notificationFeedIds.get(item) === id);
		if (!item || typeof item.close !== 'function') return false;
		item.close(); return true;
	}

	private clearNotifications(): boolean {
		const model = this.notificationFeedModel();
		if (!model) return false;
		for (const item of [...model.notifications]) if (typeof item.close === 'function') item.close();
		return true;
	}

	private toolWindow(label: string, icon: string, id: string, defaultPart: ToolWindowPart, kind: 'view' | 'container' = 'view'): WorkbenchAction {
		this.toolWindowTargets.set(id, { label, kind });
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
		const pressed = () => (id === projectContainer && !!this.projectDetachedHost) ||
			(id === databaseContainer && !!this.databaseDetachedHost) ||
			(id === javaRunContainer && !!this.runDetachedHost) ||
			(this.layout.isVisible(part()) && (container ? this.views.isViewContainerVisible(id) : this.views.isViewVisible(id)));
		const open = async () => {
			if (id === projectContainer) this.setProjectRemovedFromSidebar(false);
			if (id === projectContainer && this.isProjectDetachedMode()) {
				await this.openProjectDetachedHost();
				return;
			}
			if (id === databaseContainer && this.isDatabaseDetachedMode()) {
				await this.openDatabaseDetachedHost();
				return;
			}
			if (id === javaRunContainer && this.isRunDetachedMode()) {
				await this.openRunDetachedHost();
				return;
			}
			if (part() === Parts.PANEL_PART && this.layoutPreferences.get(this.currentMode()) !== 'custom') {
				this.dockPanelAtBottom();
			}
			if (id === filesContainer && this.currentMode() === 'database') {
				await openDatabaseFiles(this.views);
			} else if (id === 'outline') {
				await this.commands.executeCommand('outline.focus');
			} else {
				await (container ? this.views.openViewContainer(id, true) : this.views.openView(id, true));
			}
			this.rememberLayout('custom');
			this.captureModeLayout(this.currentMode());
			this.updateToolButtons();
		};
		return {
			label, icon, pressed, open, compact: true, dragTarget: { id, kind },
			contextMenu: (button, point) => this.showToolWindowContextMenu(button, label, id, kind, point),
			run: async () => {
				if (pressed()) {
					if (id === projectContainer && this.projectDetachedHost) {
						await this.hideProjectDetachedHost();
						return;
					}
					if (id === databaseContainer && this.databaseDetachedHost) {
						await this.hideDatabaseDetachedHost();
						return;
					}
					if (id === javaRunContainer && this.runDetachedHost) {
						await this.hideRunDetachedHost();
						return;
					}
					this.layout.setPartHidden(true, part());
					this.rememberLayout('custom');
					this.captureModeLayout(this.currentMode());
					this.updateToolButtons();
				} else {
					await open();
				}
			},
		};
	}

	private updateToolButtons(): void {
		for (const action of [...this.toolActions, ...this.databaseTopActions]) {
			action.button?.setAttribute('aria-pressed', String(action.pressed?.() === true));
		}
		if (this.javaToolActions?.[0]?.button) this.javaToolActions[0].button.hidden = this.projectRemovedFromSidebar;
		this.updateToolWindowHeaders();
	}

	private async launchJava(debug: boolean): Promise<void> {
		if (debug) {
			this.dockPanelAtBottom();
			await this.views.openViewContainer(javaDebugContainer);
		} else if (this.isRunDetachedMode()) {
			await this.openRunDetachedHost();
		} else {
			this.dockPanelAtBottom();
			await this.views.openView('rocketbrain.java.runTool');
		}
		if (this.selectedRunConfiguration) {
			if (['junit', 'testng', 'maven', 'gradle'].includes(this.selectedRunConfiguration.type || '')) {
				await this.commands.executeCommand('rocketbrain.java.runConfigDialog.run',
					{ id: this.selectedRunConfiguration.id, debug });
			} else {
				await this.commands.executeCommand(debug ? 'rocketbrain.java.workbench.debug' : 'rocketbrain.java.workbench.run',
					{ id: this.selectedRunConfiguration.id });
			}
		} else {
			await this.commands.executeCommand(debug ? 'rocketbrain.java.debugContextConfiguration' : 'rocketbrain.java.runContextConfiguration');
		}
	}

	dispose(): void {
		this.disposables.dispose();
	}
}

registerWorkbenchContribution2('rocketbrain.desktop.workbench', RocketbrainWorkbench, WorkbenchPhase.AfterRestored);
// END ROCKETBRAIN WORKBENCH
