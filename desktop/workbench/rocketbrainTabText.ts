import { Disposable, DisposableMap, DisposableStore } from '../../base/common/lifecycle.js';
import { RunOnceScheduler } from '../../base/common/async.js';
import { Emitter } from '../../base/common/event.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { EditorsOrder, GroupModelChangeKind } from '../common/editor.js';
import type { EditorInput } from '../common/editor/editorInput.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../common/contributions.js';
import type { IWorkbenchContribution } from '../common/contributions.js';
import { IEditorGroupsService } from '../services/editor/common/editorGroupsService.js';
import type { IEditorGroup } from '../services/editor/common/editorGroupsService.js';

// BEGIN ROCKETBRAIN TAB TEXT
// Editor > General > Editor Tabs: what a tab says (extension, folder, tooltip, mark of an unsaved file) and the order of sorted tabs.
// The control of the tabs asks here for each row it draws (desktop/editor-tab-text.cjs); the order is kept by the class below.

export const tabTextKeys = {
	extension: 'rocketbrain.workbench.editorTabExtension', folder: 'rocketbrain.workbench.editorTabFolder',
	modified: 'rocketbrain.workbench.editorTabMarkModified', path: 'rocketbrain.workbench.editorTabPathOnHover',
	sorted: 'rocketbrain.workbench.editorTabSort',
} as const;
export interface TabTextOptions { readonly extension: boolean; readonly folder: boolean; readonly modified: boolean; readonly path: boolean; readonly sorted: boolean }

/** The settings as they are. A setting that nobody registered has the value the originals start with. */
export function tabTextOptions(read: (key: string) => unknown): TabTextOptions {
	return { extension: read(tabTextKeys.extension) !== false, folder: read(tabTextKeys.folder) !== false, modified: read(tabTextKeys.modified) === true,
		path: read(tabTextKeys.path) !== false, sorted: read(tabTextKeys.sorted) === true };
}
export const affectsTabText = (event: { affectsConfiguration(key: string): boolean }): boolean => Object.values(tabTextKeys).some(key => event.affectsConfiguration(key));

export interface TabLabel { name?: string; description?: string; forceDescription?: boolean }

/** The last folders of each path, as many as it takes to tell it from the others; the whole path when it is the end of another one. */
export function tellingFolders(paths: readonly string[]): string[] {
	const parts = paths.map(path => path.split(/[\\/]+/).filter(Boolean));
	return parts.map((own, at) => {
		for (let count = 1; count < own.length; count++) {
			const end = own.slice(-count).join('\n');
			if (!parts.some((other, index) => index !== at && paths[index] !== paths[at] && other.slice(-count).join('\n') === end)) return own.slice(-count).join('\\');
		}
		return own.join('\\');
	});
}

/** The name without its last extension. A name that begins with its only dot has none. */
export function withoutExtension(name: string): string {
	const dot = name.lastIndexOf('.');
	return dot > 0 ? name.slice(0, dot) : name;
}

/**
 * Writes the text of the tabs into their labels. Files of one name get the folder in front of it: `shop\Order.java`. `fileName` answers the
 * name on disk of a tab that shows a file; a tab with a name of its own (a console, a comparison) keeps that. A file at the top of the project
 * has no folder to show, the others of its name do.
 */
export function writeTabTexts(labels: readonly TabLabel[], fileNames: readonly (string | undefined)[], options: Pick<TabTextOptions, 'extension' | 'folder'>): void {
	const same = new Map<string, number[]>();
	labels.forEach((label, at) => { if (typeof label.description === 'string' && label.name && !label.forceDescription) same.set(label.name, [...same.get(label.name) ?? [], at]); });
	const folders = new Map<number, string>();
	if (options.folder) for (const group of same.values()) {
		const paths = group.map(at => labels[at].description!);
		if (new Set(paths).size > 1) tellingFolders(paths).forEach((folder, index) => folders.set(group[index], folder));
	}
	labels.forEach((label, at) => {
		if (label.name && !options.extension && label.name === fileNames[at]) label.name = withoutExtension(label.name);
		const folder = folders.get(at);
		if (folder) label.name = `${folder}\\${label.name}`;
		if (!label.forceDescription) label.description = '';
	});
}

/** The order of the tabs by what they say, without the case; the pinned ones stay in front. Tabs of one text keep their order. */
export function sortedTabs(texts: readonly string[], pinned: number): number[] {
	const keys = texts.map(text => text.toLowerCase());
	return keys.map((_, at) => at).sort((a, b) => Number(a >= pinned) - Number(b >= pinned) || (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : a - b));
}

const consoleFolder = /\/query-consoles\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\/(?:(.*)\/)?[^/]*$/i;
/** The folder of a tab. That of a query console bears the id of its data source and is left out. */
export function tabFolder(editor: EditorInput): string | undefined {
	const own = consoleFolder.exec(editor.resource?.path ?? '');
	return own ? own[1] : editor.getDescription();
}
/** The name on disk of what a tab shows. */
export const tabFileName = (editor: EditorInput): string | undefined => editor.resource?.path.split('/').at(-1);

/** What the tabs of a group say, in their order. */
export function tabTextsOf(editors: readonly EditorInput[], options: Pick<TabTextOptions, 'extension' | 'folder'>): string[] {
	const labels: TabLabel[] = editors.map(editor => ({ name: editor.getName(), description: tabFolder(editor) }));
	writeTabTexts(labels, editors.map(tabFileName), options);
	return labels.map(label => label.name ?? '');
}

/**
 * Puts the tabs of a group in the order of their texts. Answers how many were moved. Code OSS keeps a preview tab for good once it is moved,
 * so the tabs in front of one go behind it instead.
 */
export function sortTabs(group: Pick<IEditorGroup, 'getEditors' | 'stickyCount' | 'moveEditor' | 'isPinned'>, options: TabTextOptions): number {
	const now = [...group.getEditors(EditorsOrder.SEQUENTIAL)], wanted = sortedTabs(tabTextsOf(now, options), group.stickyCount).map(at => now[at]); let moved = 0;
	const move = (editor: EditorInput, index: number) => { group.moveEditor(editor, group as IEditorGroup, { index }); now.splice(now.indexOf(editor), 1); now.splice(index, 0, editor); moved++; };
	wanted.forEach((editor, index) => {
		if (group.isPinned(editor)) { if (now[index] !== editor) move(editor, index); return; }
		for (let from = now.indexOf(editor); from > index; from--) move(now[index], from);
	});
	return moved;
}

/** No tooltip. The label of a file takes its path where a title is empty, and adds what Git says of the file where it is a text. */
export const noTabTip = { markdown: { value: '' }, markdownNotSupportedFallback: ' ' };

/** What the extension says of tables whose tabs show a shortened name: [what the tab shows, the whole name]. */
export function tabTips(payload: unknown): Map<string, string> {
	return new Map(Array.isArray(payload) ? payload.slice(0, 512).filter((item): item is [string, string] => Array.isArray(item) && item.length === 2 && item.every(text => typeof text === 'string' && text.length <= 1024)) : []);
}
// END ROCKETBRAIN TAB TEXT

let tipsNow = new Map<string, string>();
const tipsChanged = new Emitter<void>();
export const onTabTips = tipsChanged.event;
/** The whole name of a table whose tab shows this one. */
export const tabTip = (editor: EditorInput): string | undefined => tipsNow.size ? tipsNow.get(editor.getName()) : undefined;
CommandsRegistry.registerCommand('rocketbrain.desktop.tableTabTips', (_accessor, payload: unknown) => { tipsNow = tabTips(payload); tipsChanged.fire(); });

/** Sort tabs alphabetically: at once when it is turned on, then after a tab was opened or closed or got another name. A tab that is dragged stays until then. */
export class EditorTabOrder extends Disposable implements IWorkbenchContribution {
	private readonly watched = this._register(new DisposableMap<number>());
	constructor(@IEditorGroupsService private readonly groups: IEditorGroupsService, @IConfigurationService private readonly configuration: IConfigurationService) {
		super();
		for (const group of groups.groups) this.watch(group);
		this._register(groups.onDidAddGroup(group => this.watch(group)));
		this._register(groups.onDidRemoveGroup(group => this.watched.deleteAndDispose(group.id)));
		this._register(configuration.onDidChangeConfiguration(event => { if (affectsTabText(event)) for (const group of this.groups.groups) this.sort(group); }));
	}
	private sort(group: IEditorGroup): void {
		const options = tabTextOptions(key => this.configuration.getValue(key));
		if (options.sorted) sortTabs(group, options);
	}
	private watch(group: IEditorGroup): void {
		const kept = new DisposableStore(), later = kept.add(new RunOnceScheduler(() => this.sort(group), 0));
		kept.add(group.onDidModelChange(event => {
			if ([GroupModelChangeKind.EDITOR_OPEN, GroupModelChangeKind.EDITOR_CLOSE, GroupModelChangeKind.EDITOR_LABEL, GroupModelChangeKind.EDITOR_STICKY].includes(event.kind)) later.schedule();
		}));
		this.watched.set(group.id, kept); later.schedule();
	}
}
registerWorkbenchContribution2('workbench.contrib.rocketbrainEditorTabOrder', EditorTabOrder, WorkbenchPhase.AfterRestored);
