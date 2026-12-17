import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { createCoverageWindow, showCoverageQuestion } from './rocketbrainCoverageWindow.js';
import type { CoverageLine, CoverageState, CoverageWorkbench } from './rocketbrainCoverageWindow.js';
import { gitButton, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN COVERAGE CONNECT
// What ties the coverage to the editors: a strip beside the line numbers in green, yellow or red, and what it says about a line.

const coverageLooks = ['none', 'part', 'full'] as const, coverageWords = ['Uncovered', 'Partially Covered', 'Fully Covered'] as const;
export const coverageText = ([, state, covered, branches]: CoverageLine) => [coverageWords[state], ...branches ? [`Covered ${covered}/${branches} branches`] : []];
/** The line that begins the next stretch of lines that ran alike, or the one before. */
export function coverageStep(lines: readonly CoverageLine[], from: number, by: 1 | -1): CoverageLine | undefined {
	const starts = lines.filter((line, index) => { const before = lines[index - 1]; return !before || before[0] !== line[0] - 1 || before[1] !== line[1]; });
	const own = starts.findLastIndex(line => line[0] <= from);
	return starts[own + by];
}

interface CoverageMarks { collection: ReturnType<ICodeEditor['createDecorationsCollection']>; lines: readonly CoverageLine[]; drops: { dispose(): void }[] }
export function connectCoverage(workbench: Omit<CoverageWorkbench, 'file' | 'open' | 'dialogs'> & { dialogs: Omit<GitDialogHost, 'menu' | 'pickFile' | 'pickFolder'>; changed(): void; openFile(uri: string, focus: boolean): void }) {
	const { root, say } = workbench, document = root.ownerDocument, drops: { dispose(): void }[] = [], marked = new Map<ICodeEditor, CoverageMarks>();
	let active: () => string | undefined = () => undefined, watching = false, popup: HTMLElement | undefined;
	const outer = workbench.dialogs, pick = (options: object) => workbench.run<string>('rocketbrain.desktop.pickPath', options).then(value => value ?? undefined);
	const dialogs: GitDialogHost = { root: outer.root, get closeDialog() { return outer.closeDialog; }, set closeDialog(value) { outer.closeDialog = value; }, focusBack: previous => outer.focusBack?.(previous), menu: () => undefined,
		pickFile: file => pick({ open: file ?? '', title: 'Choose a Coverage Report' }), pickFolder: folder => pick({ folder: folder ?? '' }) };
	const window = createCoverageWindow({ ...workbench, dialogs, file: () => active(), open: (uri, focus) => workbench.openFile(uri, focus) });
	const fail = (work: Promise<unknown>) => { void work.catch(say); };

	const shut = () => { if (!popup) return; popup.remove(); popup = undefined; document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape, true); };
	const outside = (event: Event) => { if (!popup?.contains(event.target as Node)) shut(); }, escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); shut(); } };
	// The line as it was measured that now stands at a line of the editor: the marks move along with the text.
	const lineAt = (editor: ICodeEditor, number: number) => { const own = marked.get(editor); if (!own) return undefined; const index = own.collection.getRanges().findIndex(range => range.startLineNumber === number); return index < 0 ? undefined : own.lines[index]; };
	const placeOf = (editor: ICodeEditor, line: CoverageLine) => { const own = marked.get(editor)!; return own.collection.getRange(own.lines.indexOf(line))?.startLineNumber ?? line[0]; };
	const explain = (editor: ICodeEditor, line: CoverageLine) => {
		shut(); const number = placeOf(editor, line), at = editor.getScrolledVisiblePosition({ lineNumber: number, column: 1 }); if (!at) return;
		const own = marked.get(editor)!, box = editor.getContainerDomNode().getBoundingClientRect(), layout = editor.getLayoutInfo(), go = (by: 1 | -1) => { const next = coverageStep(own.lines, line[0], by); if (!next) return; const to = placeOf(editor, next); editor.setPosition({ lineNumber: to, column: 1 }); editor.revealLineInCenterIfOutsideViewport(to, 1 /* at once */); explain(editor, next); };
		const previous = gitButton(document, 'arrow-up', 'Previous Coverage Mark', () => go(-1)), following = gitButton(document, 'arrow-down', 'Next Coverage Mark', () => go(1)); previous.disabled = !coverageStep(own.lines, line[0], -1); following.disabled = !coverageStep(own.lines, line[0], 1);
		const code = gitButton(document, 'file-binary', 'Show Bytecode', () => { shut(); fail(workbench.run('rocketbrain.java.showBytecode')); }), colors = gitButton(document, 'gear', 'Edit Coverage Colors', () => { shut(); fail(workbench.run('rocketbrain.desktop.settingsDialog', { page: 'Editor > Color Scheme > General' })); });
		const hide = gitPart(document, 'button', 'rb-cov-link', 'Hide coverage'), bar = gitPart(document, 'div', 'rb-cov-popup-bar'), text = gitPart(document, 'div', 'rb-cov-popup-text', coverageText(line).join('\n')); hide.type = 'button'; hide.addEventListener('click', () => { shut(); fail(window.hide()); });
		popup = gitPart(document, 'div', 'rb-cov-popup'); popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', 'Coverage of the line'); bar.append(previous, following, code, colors, hide); popup.append(bar, text);
		const font = document.defaultView!.getComputedStyle(editor.getContainerDomNode().querySelector('.view-lines') ?? editor.getContainerDomNode()); text.style.fontFamily = font.fontFamily; text.style.fontSize = font.fontSize;
		root.append(popup); const size = popup.getBoundingClientRect(), below = box.top + at.top + at.height, view = document.defaultView!;
		popup.style.left = `${Math.max(4, Math.min(view.innerWidth - size.width - 4, box.left + layout.decorationsLeft - 18))}px`; popup.style.top = `${below + size.height > view.innerHeight ? Math.max(4, box.top + at.top - size.height) : below}px`;
		document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', escape, true);
	};

	const unmark = (editor: ICodeEditor) => { const own = marked.get(editor); if (!own) return; marked.delete(editor); own.collection.clear(); for (const drop of own.drops) drop.dispose(); };
	const mark = (editor: ICodeEditor) => {
		unmark(editor); const model = editor.getModel(), lines = model && window.shown ? window.state.files?.[model.uri.toString()]?.filter(line => line[0] <= model.getLineCount()) : undefined; if (!model || !lines?.length) return;
		const collection = editor.createDecorationsCollection(lines.map(line => ({ range: { startLineNumber: line[0], startColumn: 1, endLineNumber: line[0], endColumn: 1 }, options: { description: 'rocketbrain-coverage', isWholeLine: true, stickiness: 1 /* never grows at its edges */, linesDecorationsClassName: `rb-cov-line rb-cov-${coverageLooks[line[1]]}`, linesDecorationsTooltip: coverageText(line).join(', ') } })));
		// Before the editor hears of it: it would fold the lines of a method.
		const box = editor.getContainerDomNode(), press = (event: MouseEvent) => {
			if (event.button !== 0 || !(event.target as Element | null)?.classList?.contains('rb-cov-line')) return; event.preventDefault(); event.stopPropagation();
			const at = editor.getTargetAtClientPoint(event.clientX, event.clientY)?.position, line = at && lineAt(editor, at.lineNumber); if (line) explain(editor, line);
		};
		box.addEventListener('mousedown', press, true); marked.set(editor, { collection, lines, drops: [{ dispose: () => box.removeEventListener('mousedown', press, true) }, editor.onDidScrollChange(shut)] });
	};
	const markAll = () => { shut(); for (const editor of editors()) mark(editor); };
	let editors: () => readonly ICodeEditor[] = () => [];
	const watch = (accessor: ServicesAccessor) => {
		if (watching) return; watching = true; const service = accessor.get(ICodeEditorService), open = accessor.get(IEditorService);
		editors = () => service.listCodeEditors().filter(editor => !editor.isSimpleWidget); active = () => open.activeEditor?.resource?.toString();
		const meet = (editor: ICodeEditor) => { if (editor.isSimpleWidget) return; const changed = editor.onDidChangeModel(() => mark(editor)); editor.onDidDispose(() => { changed.dispose(); marked.delete(editor); }); mark(editor); };
		for (const editor of service.listCodeEditors()) meet(editor); drops.push(service.onCodeEditorAdd(meet), open.onDidActiveEditorChange(() => window.follow()));
	};

	const on = (name: string, run: (accessor: ServicesAccessor, ...args: any[]) => unknown) => drops.push(CommandsRegistry.registerCommand(`rocketbrain.desktop.coverage.${name}`, run));
	on('update', (accessor, state?: CoverageState) => { if (!state || !Array.isArray(state.suites) || !Array.isArray(state.active)) return; watch(accessor); window.update(state); markAll(); workbench.changed(); });
	on('ask', async (accessor, name?: string) => {
		const settings = accessor.get(IConfigurationService), answer = await showCoverageQuestion(dialogs, String(name ?? ''));
		if (answer && !answer.again) await settings.updateValue('rocketbrain.java.coverage.whenGathered', answer.how);
		return answer?.how;
	});
	on('manage', () => window.manage()); on('generate', () => window.generate()); on('hide', () => window.shown ? window.hide() : undefined); on('close', () => window.close());
	on('show', () => workbench.show().then(() => window.focus()));
	return {
		// How many suites are shown.
		get suites() { return window.shown ? window.state.active.length : 0; },
		// Runs whenever the tool window headers are drawn. The window belongs to whichever part it was moved to.
		update(button: HTMLButtonElement, shown: boolean) { window.header(button, shown); if (shown) window.attach(workbench.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); },
		dispose() { shut(); for (const editor of [...marked.keys()]) unmark(editor); for (const drop of drops.splice(0)) drop.dispose(); window.dispose(); },
	};
}
// END ROCKETBRAIN COVERAGE CONNECT
