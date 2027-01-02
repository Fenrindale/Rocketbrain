import { addDisposableListener, onDidRegisterWindow } from '../../base/browser/dom.js';
import { mainWindow } from '../../base/browser/window.js';
import { Disposable, DisposableStore } from '../../base/common/lifecycle.js';
import { isEqual } from '../../base/common/resources.js';
import type { URI } from '../../base/common/uri.js';
import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { getCodeEditor } from '../../editor/browser/editorBrowser.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import type { ITextResourceEditorInput } from '../../platform/editor/common/editor.js';
import { IFileService } from '../../platform/files/common/files.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { IStorageService, StorageScope } from '../../platform/storage/common/storage.js';
import { IWorkspaceContextService } from '../../platform/workspace/common/workspace.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../common/contributions.js';
import type { IWorkbenchContribution } from '../common/contributions.js';
import { IEditorGroupsService } from '../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { IWorkbenchLayoutService } from '../services/layout/browser/layoutService.js';
import { editorExtraKeys } from './rocketbrainEditorExtras.js';

// BEGIN ROCKETBRAIN ADVANCED SETTINGS
// The rows of Settings > Advanced Settings and of System Settings that belong to the window rather than to the text of an editor
// (docs/desktop-05940-advanced-settings.md): the tab a declaration opens in, README.md at the first start of a project, saving while nobody
// works, the icons of tool window headers. Lists, the Project tree and the terminal read their rows themselves (desktop/disk-news.cjs,
// desktop/tree-key-selection.cjs, desktop/keyboard-defaults.cjs, src/project-window-vscode.js).

export const advancedSettingKeys = {
	sameTab: 'rocketbrain.editor.openDeclarationInSameTab', mainWindow: 'rocketbrain.editor.openDeclarationInMainWindow', readme: 'rocketbrain.workbench.openReadmeOnFirstStart',
	headerIcons: 'rocketbrain.workbench.alwaysShowHeaderIcons', cyclic: 'rocketbrain.workbench.cyclicLists', idle: 'rocketbrain.workbench.saveWhenIdle', idleSeconds: 'rocketbrain.workbench.saveWhenIdleSeconds',
	enter: 'rocketbrain.project.enterFocusesEditor', nested: 'rocketbrain.project.collapseNestedRows', scratches: 'rocketbrain.project.showScratchesAndConsoles',
	shiftEnter: 'rocketbrain.terminal.shiftEnterSendsEscape', projectParent: 'rocketbrain.datagrip.newProject.defaultParent',
	recentProjects: 'rocketbrain.workbench.recentProjectsLimit', recentFiles: 'rocketbrain.workbench.recentFilesLimit', recentLocations: 'rocketbrain.workbench.recentLocationsLimit',
	localHistory: 'rocketbrain.localHistory.days', expressions: 'rocketbrain.debugger.recentExpressions', temporaryRuns: 'rocketbrain.run.temporaryConfigurationsLimit', confirmRerun: 'rocketbrain.run.confirmRerun',
	requestsLog: 'rocketbrain.http.requestsLogLimit', codeVision: 'rocketbrain.java.codeVision.minimumUsages', safePush: 'rocketbrain.git.safeForcePush', warnPush: 'rocketbrain.git.warnForcePush', skipHooks: 'rocketbrain.git.skipHooks',
	windowsCertificates: 'rocketbrain.git.windowsCertificates', updateInfo: 'rocketbrain.git.openUpdateInfo', submodules: 'rocketbrain.git.cloneSubmodules', branchSymbol: 'rocketbrain.git.branchNameSymbol',
	findScope: 'rocketbrain.find.keepScope',
} as const;
type AdvancedSettingNode = { type: string; default: unknown; scope: number; enum?: string[]; minimum?: number; maximum?: number; description: string };
const advancedSettingNode = (usual: boolean | number | string, description: string, more: Partial<AdvancedSettingNode> = {}): AdvancedSettingNode => ({ type: typeof usual, default: usual, scope: 1 /* the application */, description, ...more });
export const advancedSettingNodes: Record<string, AdvancedSettingNode> = {
	[editorExtraKeys.paste]: advancedSettingNode('above', 'Where a line goes that was copied without a selection: above the line of the caret, to the caret, or, inside a line, to the caret without the spaces around it.', { enum: ['above', 'caret', 'trim'] }),
	[editorExtraKeys.zoomBox]: advancedSettingNode(true, 'Shows the font size for a moment when it changes in an editor.'),
	[editorExtraKeys.tabs]: advancedSettingNode('line', 'How a tab looks where whitespace shows.', { enum: ['arrow', 'chevron', 'line'] }),
	[editorExtraKeys.numbers]: advancedSettingNode(-1, 'By how much larger or smaller the line numbers are than the text of the editor.', { minimum: -20, maximum: 20 }),
	[editorExtraKeys.longLines]: advancedSettingNode(100000, 'A file with a line of more characters opens with wrapped lines.', { minimum: 1, maximum: 100000000 }),
	[editorExtraKeys.longBanner]: advancedSettingNode(true, 'Says above a file that its lines are wrapped because one of them is very long.'),
	[editorExtraKeys.comment]: advancedSettingNode(true, 'Moves the caret to the next line after Comment with Line Comment without a selection.'),
	[advancedSettingKeys.sameTab]: advancedSettingNode(false, 'Going to a declaration opens its file in the place of the tab in front, unless that tab has unsaved changes or is pinned.'),
	[advancedSettingKeys.mainWindow]: advancedSettingNode(false, 'Going to a declaration from a detached window opens its file in the main window.'),
	[advancedSettingKeys.readme]: advancedSettingNode(true, 'Opens README.md of a project that is opened for the first time and has no open file.'),
	[advancedSettingKeys.headerIcons]: advancedSettingNode(false, 'Shows the icons in the header of a tool window also while the window is neither in use nor under the pointer.'),
	[advancedSettingKeys.cyclic]: advancedSettingNode(true, 'In lists and trees, Up on the first row goes to the last one and Down on the last row to the first one.'),
	[advancedSettingKeys.idle]: advancedSettingNode(false, 'Saves changed files when nothing was pressed and the pointer did not move for "rocketbrain.workbench.saveWhenIdleSeconds".'),
	[advancedSettingKeys.idleSeconds]: advancedSettingNode(15, 'Seconds without a key or the pointer after which changed files are saved.', { minimum: 1, maximum: 86400 }),
	[advancedSettingKeys.enter]: advancedSettingNode(true, 'Enter on a file in Project moves the focus to the editor. Without this the focus stays in Project.'),
	[advancedSettingKeys.nested]: advancedSettingNode(true, 'A closed row of Project closes the rows inside it too.'),
	[advancedSettingKeys.scratches]: advancedSettingNode(true, 'Lists scratch files and query consoles under the project in Project.'),
	[advancedSettingKeys.shiftEnter]: advancedSettingNode(true, 'Shift+Enter in the terminal sends Escape and Enter, which programs can tell from Enter alone.'),
	[advancedSettingKeys.projectParent]: advancedSettingNode('', 'The folder that is chosen at first where a project is opened or made.'),
	[advancedSettingKeys.recentProjects]: advancedSettingNode(50, 'How many projects the lists of recent projects show.', { minimum: 1, maximum: 10000 }),
	[advancedSettingKeys.recentFiles]: advancedSettingNode(50, 'How many files Recent Files shows.', { minimum: 1, maximum: 10000 }),
	[advancedSettingKeys.recentLocations]: advancedSettingNode(25, 'How many places Recent Locations keeps.', { minimum: 1, maximum: 10000 }),
	[advancedSettingKeys.localHistory]: advancedSettingNode(5, 'For how many days on which something changed Local History keeps its versions.', { minimum: 1, maximum: 10000 }),
	[advancedSettingKeys.expressions]: advancedSettingNode(50, 'How many expressions the debugger remembers for its lists.', { minimum: 1, maximum: 10000 }),
	[advancedSettingKeys.temporaryRuns]: advancedSettingNode(5, 'How many run configurations stay that were made by running something from its source.', { minimum: 1, maximum: 10000 }),
	[advancedSettingKeys.confirmRerun]: advancedSettingNode(true, 'Asks before a program that still runs is stopped to run it again.'),
	[advancedSettingKeys.requestsLog]: advancedSettingNode(50, 'How many requests the log of the HTTP client keeps.', { minimum: 1, maximum: 10000 }),
	[advancedSettingKeys.codeVision]: advancedSettingNode(0, 'The number of usages from which on they are written above Java code. With 0 it also says that there are none.', { minimum: 0, maximum: 10000 }),
	[advancedSettingKeys.safePush]: advancedSettingNode(true, 'Force Push does nothing when the branch of the remote has commits that were never fetched (--force-with-lease). Without this it takes the place of whatever is there (--force).'),
	[advancedSettingKeys.warnPush]: advancedSettingNode(true, 'Asks before a branch of the remote is overwritten by Force Push.'),
	[advancedSettingKeys.skipHooks]: advancedSettingNode(false, 'Commits are made without the hooks of the repository (--no-verify).'),
	[advancedSettingKeys.windowsCertificates]: advancedSettingNode(false, 'Git trusts the certificates that Windows trusts when it connects to a server over HTTPS. Only on Windows.'),
	[advancedSettingKeys.updateInfo]: advancedSettingNode(true, 'Shows the received commits in the Git window after Update Project.'),
	[advancedSettingKeys.submodules]: advancedSettingNode(true, 'Clone Repository starts with its check box for submodules ticked.'),
	[advancedSettingKeys.findScope]: advancedSettingNode(false, 'Find in Files starts with the place that was searched last, also after a restart. Without this it starts with the whole project.'),
	[advancedSettingKeys.branchSymbol]: advancedSettingNode('-', 'What takes the place of a blank and of other signs that the name of a branch cannot have.'),
};

/** The file of a project's root that is its README.md, whatever the case of its letters. */
export const readmeOf = <T extends { name: string; isDirectory?: boolean; resource: unknown }>(children: readonly T[] | undefined): T | undefined => children?.filter(item => !item.isDirectory && /^readme\.md$/iu.test(item.name)).sort((a, b) => a.name < b.name ? -1 : 1)[0];

/** Tells once that nobody did anything for so long, and again after the next thing that was done. */
export function createIdleWatch(host: { now(): number; seconds(): number; idle(): void }) {
	let last = host.now(), isTold = false;
	return { touched() { last = host.now(); isTold = false; }, look() { if (!isTold && host.now() - last >= Math.max(1, host.seconds()) * 1000) { isTold = true; host.idle(); } } };
}

interface DeclarationGroup { readonly id: number; readonly activeEditor: DeclarationTab | null; isSticky(tab: DeclarationTab): boolean; contains(tab: DeclarationTab): boolean; findEditors(resource: URI): readonly unknown[]; closeEditor(tab: DeclarationTab, options?: { preserveFocus: boolean }): Promise<unknown> }
interface DeclarationTab { readonly resource?: URI; isDirty(): boolean }
export interface DeclarationHost {
	readonly groups: readonly DeclarationGroup[];
	holds(group: DeclarationGroup, editor: ICodeEditor): boolean;
	/** The group in front in the main window, when this one is in another window. */
	mainGroup(group: DeclarationGroup): DeclarationGroup | undefined;
	open(input: ITextResourceEditorInput, group: DeclarationGroup): Promise<ICodeEditor | null>;
	read(key: string): unknown;
	isSame(a: URI | undefined, b: URI | undefined): boolean;
}
/** Opens what a declaration leads to where the settings say. Null leaves it to Code OSS. */
export async function openDeclaration(host: DeclarationHost, input: ITextResourceEditorInput, source: ICodeEditor | null, isBeside?: boolean): Promise<ICodeEditor | null> {
	if (isBeside || !source || !input.resource || (input.options as { selectionSource?: string } | undefined)?.selectionSource !== 'code.jump') return null;
	const group = host.groups.find(item => host.holds(item, source)), main = group && host.read(advancedSettingKeys.mainWindow) === true ? host.mainGroup(group) : undefined; if (!group) return null;
	if (main) return host.open(input, main);
	const old = group.activeEditor;
	if (host.read(advancedSettingKeys.sameTab) !== true || !old || old.isDirty() || group.isSticky(old) || host.isSame(old.resource, input.resource) || host.groups.some(item => item.findEditors(input.resource).length)) return null;
	const opened = await host.open(input, group);
	if (opened && group.activeEditor !== old && group.contains(old) && !old.isDirty()) await group.closeEditor(old, { preserveFocus: true });
	return opened;
}
// END ROCKETBRAIN ADVANCED SETTINGS

export class AdvancedSettingsParts extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.rocketbrainAdvancedSettings';
	private readonly idle = this._register(new DisposableStore());
	constructor(@IConfigurationService private readonly configuration: IConfigurationService, @IWorkbenchLayoutService private readonly layout: IWorkbenchLayoutService, @IEditorService private readonly editors: IEditorService, @IEditorGroupsService private readonly groups: IEditorGroupsService,
		@ICodeEditorService codeEditors: ICodeEditorService, @IStorageService storage: IStorageService, @IWorkspaceContextService private readonly workspace: IWorkspaceContextService, @IFileService private readonly files: IFileService) {
		super();
		const read = (key: string) => configuration.getValue(key);
		this._register(codeEditors.registerCodeEditorOpenHandler((input, source, isBeside) => openDeclaration({
			groups: groups.groups as unknown as DeclarationHost['groups'], read, isSame: (a, b) => isEqual(a, b),
			holds: (group, editor) => !!(group as unknown as { element?: HTMLElement }).element?.contains(editor.getContainerDomNode()),
			mainGroup: group => { const part = groups.getPart(group.id); return part === groups.mainPart ? undefined : groups.mainPart.activeGroup as unknown as DeclarationGroup; },
			open: async (asked, group) => getCodeEditor((await editors.openEditor(asked, group.id))?.getControl()),
		}, input, source, isBeside)));
		this.apply(); this._register(configuration.onDidChangeConfiguration(event => { if ([advancedSettingKeys.headerIcons, advancedSettingKeys.idle].some(key => event.affectsConfiguration(key))) this.apply(); }));
		if (storage.isNew(StorageScope.WORKSPACE) && read(advancedSettingKeys.readme) !== false) void this.openReadme().catch(() => undefined);
	}
	private apply(): void {
		this.layout.mainContainer.classList.toggle('rb-header-icons', this.configuration.getValue(advancedSettingKeys.headerIcons) === true);
		this.idle.clear(); if (this.configuration.getValue(advancedSettingKeys.idle) !== true) return;
		const watch = createIdleWatch({ now: () => Date.now(), seconds: () => Number(this.configuration.getValue(advancedSettingKeys.idleSeconds)) || 15, idle: () => void this.editors.saveAll({ reason: 2 /* a saving by itself */ }).catch(() => undefined) });
		const hear = (view: Window) => { for (const name of ['keydown', 'mousedown', 'mousemove', 'wheel']) this.idle.add(addDisposableListener(view, name, () => watch.touched(), { capture: true, passive: true })); };
		hear(mainWindow); this.idle.add(onDidRegisterWindow(({ window }) => hear(window)));
		const timer = mainWindow.setInterval(() => watch.look(), 1000); this.idle.add({ dispose: () => mainWindow.clearInterval(timer) });
	}
	/** A project that was never open here, with no file in front. */
	private async openReadme(): Promise<void> {
		const folder = this.workspace.getWorkspace().folders[0]?.uri; if (!folder || this.groups.groups.some(group => group.count)) return;
		const file = readmeOf((await this.files.resolve(folder)).children); if (!file || this.groups.groups.some(group => group.count)) return;
		await this.editors.openEditor({ resource: file.resource, options: { pinned: true } });
	}
}
Registry.as<{ registerConfiguration(node: { id: string; properties: Record<string, AdvancedSettingNode> }): unknown }>('base.contributions.configuration').registerConfiguration({ id: 'rocketbrainAdvancedSettings', properties: advancedSettingNodes });
registerWorkbenchContribution2(AdvancedSettingsParts.ID, AdvancedSettingsParts, WorkbenchPhase.AfterRestored);
