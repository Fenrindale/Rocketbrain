import type { Dimension } from '../../base/browser/dom.js';
import type { CancellationToken } from '../../base/common/cancellation.js';
import { ThemeIcon } from '../../base/common/themables.js';
import type { URI } from '../../base/common/uri.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import type { IEditorOptions } from '../../platform/editor/common/editor.js';
import { SyncDescriptor } from '../../platform/instantiation/common/descriptors.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { IStorageService } from '../../platform/storage/common/storage.js';
import { ITelemetryService } from '../../platform/telemetry/common/telemetry.js';
import { IThemeService } from '../../platform/theme/common/themeService.js';
import { EditorExtensions, EditorInputCapabilities } from '../common/editor.js';
import type { IEditorOpenContext } from '../common/editor.js';
import { EditorInput } from '../common/editor/editorInput.js';
import { IEditorGroupsService } from '../services/editor/common/editorGroupsService.js';
import type { IEditorGroup } from '../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { EditorPaneDescriptor } from './editor.js';
import type { IEditorPaneRegistry } from './editor.js';
import { EditorPane } from './parts/editor/editorPane.js';

// BEGIN ROCKETBRAIN GIT EDITORS
// Tabs of the editor that the Git window fills: Compare Branches (docs/desktop-05990-git-details.md). They are not there any more after a restart.

/** What a tab shows. dispose: the tab was closed. */
export interface GitEditorContent { readonly title: string; readonly icon: string; readonly node: HTMLElement; show(): void; focus(): void; dispose(): void }
const gitEditorId = 'rocketbrain.gitEditor';
// END ROCKETBRAIN GIT EDITORS

class GitEditorInput extends EditorInput {
	constructor(readonly content: GitEditorContent) { super(); }
	override get typeId(): string { return gitEditorId; }
	override get editorId(): string { return gitEditorId; }
	override get resource(): URI | undefined { return undefined; }
	// One place at a time: there is only one list of commits behind it.
	override get capabilities(): EditorInputCapabilities { return EditorInputCapabilities.Readonly | EditorInputCapabilities.Singleton; }
	override getName(): string { return this.content.title; }
	override getIcon(): ThemeIcon { return ThemeIcon.fromId(this.content.icon); }
	override dispose(): void { if (!this.isDisposed()) this.content.dispose(); super.dispose(); }
}

class GitEditorPane extends EditorPane {
	private place: HTMLElement | undefined;
	constructor(group: IEditorGroup, @ITelemetryService telemetry: ITelemetryService, @IThemeService themes: IThemeService, @IStorageService storage: IStorageService) { super(gitEditorId, group, telemetry, themes, storage); }
	private get content(): GitEditorContent | undefined { return (this.input as GitEditorInput | undefined)?.content; }
	protected override createEditor(parent: HTMLElement): void {
		this.place = parent.ownerDocument.createElement('div'); this.place.className = 'rb-gitw rb-gitw-editor'; parent.append(this.place);
	}
	override async setInput(input: EditorInput, options: IEditorOptions | undefined, context: IEditorOpenContext, token: CancellationToken): Promise<void> {
		await super.setInput(input, options, context, token); const content = this.content; if (token.isCancellationRequested || !content) return;
		this.place!.replaceChildren(content.node); content.show();
	}
	override clearInput(): void { this.place?.replaceChildren(); super.clearInput(); }
	override focus(): void { super.focus(); this.content?.focus(); }
	override layout(size: Dimension): void { if (this.place) { this.place.style.width = `${size.width}px`; this.place.style.height = `${size.height}px`; } }
}

Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(EditorPaneDescriptor.create(GitEditorPane, gitEditorId, 'Git'), [new SyncDescriptor(GitEditorInput)]);
// Opens a tab and gives what closes it again.
CommandsRegistry.registerCommand('rocketbrain.desktop.gitEditor', async (accessor: ServicesAccessor, content: GitEditorContent) => {
	const editors = accessor.get(IEditorService), groups = accessor.get(IEditorGroupsService), input = new GitEditorInput(content);
	await editors.openEditor(input, { pinned: true });
	return () => { for (const group of groups.groups) if (group.contains(input)) void group.closeEditor(input); };
});
