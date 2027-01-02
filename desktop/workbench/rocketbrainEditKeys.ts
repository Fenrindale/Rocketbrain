import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { FindWidgetSearchHistory } from '../../editor/contrib/find/browser/findWidgetSearchHistory.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IStorageService } from '../../platform/storage/common/storage.js';
import { isDiffEditorInput } from '../common/editor.js';
import type { EditorInput } from '../common/editor/editorInput.js';
import { IQuickDiffModelService } from '../contrib/scm/browser/quickDiffModel.js';
import { IQuickDiffService } from '../contrib/scm/common/quickDiff.js';
import { IEditorService } from '../services/editor/common/editorService.js';

// BEGIN ROCKETBRAIN EDIT KEYS
// Keys and clicks of an editor that need more than a row of desktop/keyboard-defaults.cjs: the clicks that go to a declaration, an
// implementation or a type (desktop/editor-clicks.cjs asks here), File Structure of the Navigate menu, Search History of the find
// bar, Rollback Lines, and Escape in a comparison that a tool window opened. The keymaps of IntelliJ IDEA and DataGrip 2026.3 name
// these actions and their keys; how they look was not watched there, so each one does the plain thing its name says with what the
// workbench already has.

export type ClickKind = 'declaration' | 'implementation' | 'type';
export interface EditKeysHost {
	readonly root: HTMLElement;
	run(command: string, ...args: unknown[]): Promise<unknown>;
	menu(point: { x: number; y: number }, label: string, rows: { title: string; run(): void }[]): void;
	keep(item: { dispose(): void }): void;
}
/** The lines of one change as the gutter has them. An end of 0 says that this side has no lines: those of the other side followed the start. */
export interface ChangedLines { readonly originalStartLineNumber: number; readonly originalEndLineNumber: number; readonly modifiedStartLineNumber: number; readonly modifiedEndLineNumber: number }
interface EditKeysText { getLineCount(): number; getLineMaxColumn(line: number): number; getEOL(): string }
interface EditKeysEdit { readonly range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }; readonly text: string }
interface EditKeysFinder { getState(): { change(state: { searchString: string }, moveCursor: boolean): void } }
interface EditKeysLinks { getLinkOccurrence(position: { lineNumber: number; column: number } | null): unknown }

/**
 * The command of a click, read from the context of the editor as the rows of Ctrl+B, Ctrl+Alt+B and Ctrl+Shift+B in
 * desktop/keyboard-defaults.cjs read it. Without one, a click for the declaration is left to Code OSS and the other two do nothing.
 */
export function clickCommand(kind: ClickKind, key: (name: string) => unknown): string | undefined {
	const language = key('editorLangId'), isTrusted = !!key('isWorkspaceTrusted');
	if (kind === 'type') return key('editorHasTypeDefinitionProvider') ? 'editor.action.goToTypeDefinition' : undefined;
	if (kind === 'implementation') {
		if (language !== 'java') return key('editorHasImplementationProvider') ? 'editor.action.goToImplementation' : undefined;
		return key('rocketbrain.workspaceMode') === 'intellij' && key('resourceScheme') === 'file' && isTrusted && Number(key('workspaceFolderCount')) > 0 ? 'rocketbrain.java.goToImplementation' : undefined;
	}
	return isTrusted && (language === 'java' || language === 'sql') && (key('editorHasDefinitionProvider') || key('editorHasReferenceProvider')) ? 'rocketbrain.goToDeclarationOrUsages' : undefined;
}

/** Quick Documentation for a click on a name, as the rows of Ctrl+Q in desktop/keyboard-defaults.cjs choose it. */
export function documentationCommand(key: (name: string) => unknown): string {
	const language = key('editorLangId'), mode = key('isWorkspaceTrusted') ? key('rocketbrain.workspaceMode') : undefined;
	if (mode === 'intellij' && (language === 'java' || language === 'kotlin') && key('resourceScheme') === 'file' && Number(key('workspaceFolderCount')) > 0) return 'rocketbrain.editor.quickDocumentation';
	return mode === 'datagrip' && language === 'sql' ? 'rocketbrain.desktop.editorSourceDocumentation' : 'editor.action.showHover';
}
/** Open in Right Split for the row that is chosen in the Project or the Files window, as the rows of Shift+Enter there. */
export function splitCommand(key: (name: string) => unknown): [command: string, ...args: unknown[]] | undefined {
	const view = key('focusedView'), mode = key('rocketbrain.workspaceMode'); if (key('inputFocus')) return undefined;
	if (mode === 'intellij' && view === 'rocketbrain.project') return key('rocketbrain.project.fileSelected') ? ['rocketbrain.project.openInRightSplit'] : key('rocketbrain.project.specialFileSelected') && key('isWorkspaceTrusted') ? ['rocketbrain.project.openSpecialRight'] : undefined;
	return mode === 'datagrip' && view === 'rocketbrain.dbFiles' && key('isWorkspaceTrusted') && (key('rocketbrain.dbFiles.fileSelected') || key('rocketbrain.dbFiles.consoleSelected')) ? ['rocketbrain.db.files.rowKey', 'split'] : undefined;
}

/** File Structure for the file in the editor, as the rows of Ctrl+F12 in desktop/keyboard-defaults.cjs choose it. */
export function structureCommand(key: (name: string) => unknown): string {
	const language = key('editorLangId'), mode = key('isWorkspaceTrusted') ? key('rocketbrain.workspaceMode') : undefined;
	if (mode === 'intellij' && key('resourceScheme') === 'file' && (language === 'java' || language === 'kotlin')) return 'rocketbrain.java.fileStructure';
	return mode === 'datagrip' && language === 'sql' ? 'rocketbrain.sql.fileStructure' : 'rocketbrain.files.fileStructure';
}

/** Whether the lines first to last of the changed file belong to a change. Removed lines count at the line they followed, or at the first one. */
export function touchesChange(change: ChangedLines, first: number, last: number): boolean {
	const start = Math.max(1, change.modifiedStartLineNumber), end = change.modifiedEndLineNumber || start;
	return first <= end && last >= start;
}

/** The edit that takes one change back; `before` holds the lines that it replaced. */
export function rollbackEdit(change: ChangedLines, before: readonly string[], text: EditKeysText): EditKeysEdit {
	const from = change.modifiedStartLineNumber, to = change.modifiedEndLineNumber, eol = text.getEOL(), end = (line: number) => text.getLineMaxColumn(line);
	const range = (startLineNumber: number, startColumn: number, endLineNumber: number, endColumn: number) => ({ startLineNumber, startColumn, endLineNumber, endColumn });
	// Removed lines come back behind the line they followed, or before the first line.
	if (!to) return from ? { range: range(from, end(from), from, end(from)), text: eol + before.join(eol) } : { range: range(1, 1, 1, 1), text: before.join(eol) + eol };
	if (change.originalEndLineNumber) return { range: range(from, 1, to, end(to)), text: before.join(eol) };
	// Added lines go with one line break: the one behind them, or at the end of the file the one before them.
	if (to < text.getLineCount()) return { range: range(from, 1, to + 1, 1), text: '' };
	return { range: from > 1 ? range(from - 1, end(from - 1), to, end(to)) : range(1, 1, to, end(to)), text: '' };
}

/** The texts of Search History, the last one first. */
export function findHistoryRows(history: { forEach(run: (value: string) => void): void }, most = 20): string[] {
	const rows: string[] = []; history.forEach(value => { rows.push(value); });
	return rows.reverse().slice(0, most);
}

export function connectEditKeys(accessor: ServicesAccessor, host: EditKeysHost): void {
	const code = accessor.get(ICodeEditorService), contexts = accessor.get(IContextKeyService), settings = accessor.get(IConfigurationService), storage = accessor.get(IStorageService),
		editors = accessor.get(IEditorService), diffs = accessor.get(IQuickDiffModelService), quick = accessor.get(IQuickDiffService), document = host.root.ownerDocument;
	const on = (id: string, run: (...args: any[]) => unknown) => host.keep(CommandsRegistry.registerCommand(id, (_accessor, ...args) => run(...args)));

	// The context of an editor: the keys of the window do not say what its file is.
	const keysOf = (editor: ICodeEditor) => { const keys = editor.invokeWithinContext(inner => inner.get(IContextKeyService)); return (name: string) => keys.getContextKeyValue(name); };

	// ----- Clicks: true says that the click was taken, so Code OSS opens nothing of its own
	on('rocketbrain.desktop.clickNavigation', (kind: ClickKind) => {
		const editor = code.getFocusedCodeEditor() ?? code.getActiveCodeEditor(); if (!editor) return false;
		// The links of the editor hear the same click and open an address by themselves, and the caret stands where the click was.
		const links = editor.getContribution('editor.linkDetector') as unknown as EditKeysLinks | null;
		if (links?.getLinkOccurrence(editor.getPosition())) return true;
		const command = clickCommand(kind, keysOf(editor));
		if (command) void host.run(command).then(undefined, () => undefined);
		return !!command || kind !== 'declaration';
	});

	// Alt with the middle button (rocketbrainKeymapPage.ts hears it): the caret stands where the click was.
	on('rocketbrain.desktop.clickDocumentation', () => { const editor = code.getFocusedCodeEditor() ?? code.getActiveCodeEditor(); return editor && host.run(documentationCommand(keysOf(editor))); });
	// Alt with a double click on a file of a tree. The tree itself would open it in the same split.
	const split = (event: MouseEvent) => {
		const row = (event.target as HTMLElement | null)?.closest?.('.monaco-list-row'); if (!row || event.button !== 0 || !event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return;
		const focused = contexts.getContext(row), command = splitCommand(name => focused.getValue(name)); if (!command) return;
		event.preventDefault(); event.stopImmediatePropagation(); void host.run(...command).then(undefined, () => undefined);
	};
	host.root.addEventListener('dblclick', split, true); host.keep({ dispose: () => host.root.removeEventListener('dblclick', split, true) });

	// ----- File Structure of the menu and of the toolbar: the one command for every file
	on('rocketbrain.desktop.editorFileStructure', () => {
		// A field such as the input of a console has the focus again when the menu is gone; the file is that of the editor behind it.
		const focused = code.getFocusedCodeEditor(), editor = focused && !focused.isSimpleWidget ? focused : code.getActiveCodeEditor();
		return editor ? host.run(structureCommand(keysOf(editor))) : undefined;
	});

	// ----- Search History of the find bar
	on('rocketbrain.desktop.findHistory', () => {
		const editor = code.getFocusedCodeEditor(), field = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.find-part .monaco-findInput');
		const finder = editor?.getContribution('editor.contrib.findController') as unknown as EditKeysFinder | null;
		// The find bar keeps its texts for the project only with this setting; otherwise there is no list to show.
		if (!editor || !field || !finder || !editor.getContainerDomNode().contains(field) || settings.getValue('editor.find.history') === 'never') return;
		const rows = findHistoryRows(FindWidgetSearchHistory.getOrCreate(storage)), box = field.getBoundingClientRect(); if (!rows.length) return;
		host.menu({ x: box.left, y: box.bottom }, 'Search History', rows.map(title => ({ title, run: () => finder.getState().change({ searchString: title }, true) })));
	});

	// ----- Rollback Lines: the changes of the gutter that the caret or the selection touches go back to what the file was. The key
	// comes here while the gutter marks changes in the file; on a line without one it is Rollback… of the file, as it was before.
	on('rocketbrain.desktop.rollbackLines', () => {
		const editor = code.getFocusedCodeEditor(), model = editor?.getModel(), diff = model ? diffs.createQuickDiffModelReference(model.uri) : undefined;
		try {
			const isLocked = !!editor?.invokeWithinContext(inner => inner.get(IContextKeyService)).getContextKeyValue('editorReadonly');
			// A selection that ends before the first sign of a line leaves that line out. The lines of a fold belong to the row that shows it.
			const hidden: readonly { startLineNumber: number; endLineNumber: number }[] = editor?._getViewModel()?.getHiddenAreas() ?? [], lines = (editor?.getSelections() ?? []).map(range => {
				const last = range.endColumn === 1 && range.endLineNumber > range.startLineNumber ? range.endLineNumber - 1 : range.endLineNumber;
				return [range.startLineNumber, hidden.find(area => area.startLineNumber === last + 1)?.endLineNumber ?? last];
			});
			const found = diff && !isLocked ? diff.object.changes.filter(item => quick.isQuickDiffProviderVisible(item.providerId) && lines.some(([first, last]) => touchesChange(item.change, first, last))) : [];
			if (!editor || !model || !diff || !found.length) {
				if (contexts.getContextKeyValue('rocketbrain.git.fileChanged') || contexts.getContextKeyValue('rocketbrain.git.fileAdded')) void host.run('rocketbrain.desktop.git', 'rollbackFile').then(undefined, () => undefined);
				return;
			}
			// The changes belong to the text as the gutter last compared it; after typing they wait for the next comparison.
			if (diff.object.changesVersionId !== model.getVersionId()) return;
			// One comparison only, so that no line is put back twice: the first one of the gutter when it has a change here.
			const own = (found.find(item => diff.object.quickDiffs.find(one => one.id === item.providerId)?.kind === 'primary') ?? found[0]).providerId, edits: EditKeysEdit[] = [];
			for (const item of found.filter(one => one.providerId === own)) {
				const original = diff.object.getDiffEditorModel(item.original)?.original, before: string[] = []; if (!original) return;
				for (let line = item.change.originalStartLineNumber; line <= item.change.originalEndLineNumber; line++) before.push(original.getLineContent(line));
				edits.push(rollbackEdit(item.change, before, model));
			}
			// One step for Undo, and the file is saved when the others are.
			editor.pushUndoStop(); editor.executeEdits('rocketbrain.rollbackLines', edits.map(edit => ({ ...edit, forceMoveMarkers: true }))); editor.pushUndoStop();
		} finally { diff?.dispose(); }
	});

	// ----- Close Diff Editor: Escape in a comparison that a tool window opened closes it, and the tool window has the focus again
	const toolKey = contexts.createKey<boolean>('rocketbrain.diffFromTool', false), toolParts = '.part.sidebar, .part.auxiliarybar, .part.panel';
	let opened: { input: EditorInput; back: HTMLElement }[] = [];
	const fromTool = (input: EditorInput | undefined) => input && opened.find(item => item.input === input || item.input.matches(input));
	host.keep(editors.onWillOpenEditor(event => {
		// The focus is still where the comparison was asked for. Going back to its tab later changes nothing.
		const back = document.activeElement as HTMLElement | null; if (!back?.closest(toolParts) || !isDiffEditorInput(event.editor)) return;
		opened = [...opened.filter(item => !item.input.isDisposed() && !item.input.matches(event.editor)), { input: event.editor, back }];
	}));
	host.keep(editors.onDidActiveEditorChange(() => toolKey.set(!!fromTool(editors.activeEditor))));
	host.keep(editors.onDidCloseEditor(event => { opened = opened.filter(item => item.input !== event.editor && !item.input.matches(event.editor)); }));
	on('rocketbrain.desktop.closeToolDiff', async () => {
		const pane = editors.activeEditorPane, input = pane?.input, tool = fromTool(input); if (!pane || !input || !tool) return;
		// The next tab takes the focus as it opens, which may be after this, so it has to know that the tool window gets it. A window
		// that was hidden or drawn anew meanwhile cannot have it; then the next tab does.
		const goesBack = tool.back.isConnected && tool.back.checkVisibility();
		await editors.closeEditor({ editor: input, groupId: pane.group.id }, { preserveFocus: goesBack });
		// A changed file may ask before it closes; while the comparison stays, so does the focus.
		if (goesBack && editors.activeEditor !== input) tool.back.focus();
	});
}
// END ROCKETBRAIN EDIT KEYS
