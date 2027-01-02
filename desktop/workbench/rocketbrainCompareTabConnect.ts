import { Dimension } from '../../base/browser/dom.js';
import { mainWindow } from '../../base/browser/window.js';
import { Disposable } from '../../base/common/lifecycle.js';
import { URI } from '../../base/common/uri.js';
import type { ICodeEditor, IDiffEditor } from '../../editor/browser/editorBrowser.js';
import { IDiffProviderFactoryService } from '../../editor/browser/widget/diffEditor/diffProviderFactoryService.js';
import type { IDocumentDiffFactoryOptions } from '../../editor/browser/widget/diffEditor/diffProviderFactoryService.js';
import type { DetailedLineRangeMapping } from '../../editor/common/diff/rangeMapping.js';
import { ScrollType } from '../../editor/common/editorCommon.js';
import { ITextResourceConfigurationService } from '../../editor/common/services/textResourceConfiguration.js';
import { CommandsRegistry, ICommandService } from '../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { ServiceCollection } from '../../platform/instantiation/common/serviceCollection.js';
import { ILabelService } from '../../platform/label/common/label.js';
import type { IEditorPane } from '../common/editor.js';
import type { EditorInput } from '../common/editor/editorInput.js';
import type { DiffEditorInput } from '../common/editor/diffEditorInput.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { comparisonOptions, comparisonSetting, comparisonWrites, createCompareBar, dressWindow, markComparison } from './rocketbrainCompareTab.js';
import type { CompareBar, CompareConfiguration, CompareSide } from './rocketbrainCompareTab.js';
import { DiffRulesProvider, changedLineCount } from './rocketbrainDiffRules.js';
import type { HistoryDiffOptions } from './rocketbrainLocalHistory.js';
import { showRecordedMenu } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN COMPARE TAB CONNECT
// What ties the tools above a comparison tab to the diff editor of Code OSS (desktop/compare-tab.cjs puts them there).

type ComparedChange = Pick<DetailedLineRangeMapping, 'original' | 'modified'>;
/** The change the arrows go to from a line of one side; none before the first and behind the last one. */
export function changeBeside(changes: readonly ComparedChange[], side: 'original' | 'modified', line: number, lines: number, by: 1 | -1): ComparedChange | undefined {
	const start = (change: ComparedChange) => Math.min(change[side].startLineNumber, lines);
	return by > 0 ? changes.find(change => start(change) > line) : [...changes].reverse().find(change => start(change) < line && change[side].endLineNumberExclusive <= line);
}

/** The file a side shows: itself, or the one a revision of Git belongs to. */
export function comparedFile(uri: URI | undefined): { file: URI; revision?: string } | undefined {
	if (uri?.scheme === 'file') return { file: uri };
	if (uri?.scheme !== 'git') return undefined;
	try { const { path, ref } = JSON.parse(uri.query) as { path?: unknown; ref?: unknown }; return typeof path === 'string' && typeof ref === 'string' ? { file: URI.file(path), revision: ref } : undefined; } catch { return undefined; }
}

/** The name above one side. A tab named "one ↔ other" says what its texts are, where they are no files. */
export function comparedName(uri: URI | undefined, other: URI | undefined, title: string, isRight: boolean, label: (uri: URI, relative: boolean) => string): { name: string; tip: string } {
	const own = comparedFile(uri), beside = comparedFile(other), parts = title.split(' ↔ '), last = uri?.path.slice(uri.path.lastIndexOf('/') + 1) ?? '';
	// Git keeps what is staged under no name, and what it had before a change under a tilde.
	if (own?.revision !== undefined) return { name: own.revision === '' ? 'Staged' : own.revision === '~' ? 'HEAD' : own.revision, tip: label(own.file, false) };
	if (own) return { name: beside?.revision === undefined ? label(own.file, true) : 'Local', tip: label(own.file, false) };
	if (uri?.scheme === 'rocketbrain-no-revision') return { name: '', tip: '' };
	return { name: parts.length === 2 ? parts[isRight ? 1 : 0] : last, tip: '' };
}

/** The name of the tab once its sides are swapped, where it names both of them. */
export function swappedTitle(title: string | undefined): string | undefined {
	for (const between of [' ↔ ', ' - ']) { const parts = title?.split(between); if (parts?.length === 2) return `${parts[1]}${between}${parts[0]}`; }
	return title;
}
// END ROCKETBRAIN COMPARE TAB CONNECT

const compareTabs = new WeakMap<object, CompareTab>();

export class CompareTab extends Disposable {
	/** Where the diff editor stands, and the services it is made with: its differences come from Code OSS or from the rules of the Settings menu. */
	readonly content: HTMLElement;
	readonly services: IInstantiationService;
	private readonly bar: CompareBar;
	private readonly rules = new Map<unknown, DiffRulesProvider>();
	private control: IDiffEditor | undefined;
	private input: DiffEditorInput | undefined;
	private changes: readonly DetailedLineRangeMapping[] | undefined;
	private set: HistoryDiffOptions;
	private size = Dimension.None;
	private isEven = true;
	/** The side the caret was in last: a click on a button takes the focus away. */
	private focused: 'original' | 'modified' = 'modified';
	private files: { text: string; hasPrevious: boolean; hasNext: boolean } | undefined;

	constructor(
		private readonly parent: HTMLElement,
		private readonly pane: IEditorPane,
		@IInstantiationService instantiation: IInstantiationService,
		@IDiffProviderFactoryService usual: IDiffProviderFactoryService,
		@ITextResourceConfigurationService private readonly settings: ITextResourceConfigurationService,
		@IConfigurationService private readonly configuration: IConfigurationService,
		@IContextKeyService private readonly context: IContextKeyService,
		@ICommandService private readonly commands: ICommandService,
		@IEditorService private readonly editors: IEditorService,
		@ILabelService private readonly labels: ILabelService
	) {
		super();
		const document = parent.ownerDocument;
		this.set = this.read();
		this.bar = createCompareBar(document, {
			menu: (point, label, entries) => { showRecordedMenu(this.dressed(), point, label, entries); },
			step: by => this.step(by), file: by => { void this.commands.executeCommand(by > 0 ? 'rocketbrain.vcs.compareNextFile' : 'rocketbrain.vcs.comparePreviousFile'); },
			source: () => { void this.source(); }, swap: () => { void this.swap(); }, separate: () => { void this.commands.executeCommand('workbench.action.moveEditorToNewWindow'); },
			choose: next => { void this.choose(next); }, resized: () => this.fit()
		});
		this.content = document.createElement('div'); this.content.className = 'rb-compare-content';
		parent.append(this.bar.node, this.content);
		this.services = this._register(instantiation.createChild(new ServiceCollection([IDiffProviderFactoryService, {
			_serviceBrand: undefined,
			createDiffProvider: (options: IDocumentDiffFactoryOptions) => {
				const key = options.diffAlgorithm; let rules = this.rules.get(key);
				if (!rules) { rules = new DiffRulesProvider(usual.createDiffProvider(options), isEven => this.fold(isEven)); rules.set(this.set); this.rules.set(key, rules); }
				return rules;
			}
		}])));
		this._register(settings.onDidChangeConfiguration(event => {
			const uri = this.input?.modified.resource;
			if (event.affectsConfiguration(uri, 'diffEditor') || event.affectsConfiguration(uri, 'editor.wordWrap') || event.affectsConfiguration(uri, comparisonSetting)) this.chosen();
		}));
		this._register(context.onDidChangeContext(event => { if (event.affectsSome(fileKeys)) this.show(); }));
		this.chosen(); compareTabs.set(pane, this);
	}

	connect(control: IDiffEditor): void {
		this.control = control;
		this._register(control.onDidUpdateDiff(() => { this.changes = control.getDiffComputationResult()?.changes2; this.show(); }));
		for (const [editor, side] of [[control.getOriginalEditor(), 'original'], [control.getModifiedEditor(), 'modified']] as const) {
			this._register(editor.onDidChangeCursorPosition(() => this.show())); this._register(editor.onDidChangeModel(() => this.show()));
			this._register(editor.onDidFocusEditorText(() => { this.focused = side; this.show(); }));
		}
	}

	open(input: EditorInput | undefined): void {
		this.input = input as DiffEditorInput | undefined; this.files = undefined; this.focused = 'modified'; this.changes = input ? this.control?.getDiffComputationResult()?.changes2 : undefined;
		this.chosen(); this.show();
	}

	/** What is left for the diff editor of the place the pane has. */
	inner(size: Dimension): Dimension { this.size = size; this.dressed(); return new Dimension(size.width, Math.max(0, size.height - this.bar.node.offsetHeight)); }
	settingsMenu(): void { this.bar.settings(); }

	step(by: 1 | -1): void {
		const place = this.place(), change = place && changeBeside(this.changes ?? [], place.side, place.line, place.lines, by); if (!change || !this.control) return;
		for (const [editor, side] of [[this.control.getOriginalEditor(), 'original'], [this.control.getModifiedEditor(), 'modified']] as const) editor.setPosition({ lineNumber: Math.max(1, change[side].startLineNumber), column: 1 });
		const range = change[place.side].toExclusiveRange(); place.editor.revealRangeInCenterIfOutsideViewport(range, ScrollType.Smooth); if (!place.editor.hasTextFocus()) place.editor.focus();
	}

	async source(): Promise<void> {
		const place = this.place(), sides = { original: comparedFile(this.input?.original.resource), modified: comparedFile(this.input?.modified.resource) }, found = place && (sides[place.side] ?? sides.modified ?? sides.original);
		if (!found) return;
		await this.editors.openEditor({ resource: found.file, options: { pinned: true, selection: { startLineNumber: place.line, startColumn: place.column } } }, this.pane.group);
	}

	async swap(): Promise<void> {
		const input = this.input, group = this.pane.group; if (!input || !this.canSwap()) return;
		const now = input.toUntyped({ preserveViewState: group.id, preserveResource: true }); if (!now) return;
		// As in Code OSS: a document with changes stays open in a tab of its own, so nothing asks whether to save it.
		if (input.modified.isModified() && !this.editors.findEditors({ resource: input.modified.resource!, typeId: input.modified.typeId, editorId: input.modified.editorId }).length) await this.editors.openEditor({ ...now.modified, options: { pinned: true, inactive: true } }, group);
		await this.editors.replaceEditors([{ editor: input, replacement: { ...now, label: swappedTitle(input.getPreferredName()), original: now.modified, modified: now.original, options: { ...now.options, pinned: true } } }], group);
	}

	private canSwap(): boolean {
		const own = (input: EditorInput | undefined) => input?.resource?.scheme === 'file' || input?.resource?.scheme === 'untitled';
		return own(this.input?.original) && own(this.input?.modified) && !this.input!.original.isReadonly();
	}

	/** The side with the caret. */
	private place(): { side: 'original' | 'modified'; editor: ICodeEditor; line: number; column: number; lines: number } | undefined {
		const control = this.control; if (!control) return undefined;
		const side = this.focused, editor = side === 'original' ? control.getOriginalEditor() : control.getModifiedEditor(), model = editor.getModel(), position = editor.getPosition();
		return model ? { side, editor, line: position?.lineNumber ?? 1, column: position?.column ?? 1, lines: model.getLineCount() } : undefined;
	}

	private read(): HistoryDiffOptions { return comparisonOptions(this.settings.getValue<CompareConfiguration>(this.input?.modified.resource) ?? {}); }
	private chosen(): void {
		this.set = this.read(); this.bar.options(this.set); markComparison(this.content, this.set);
		for (const rules of this.rules.values()) rules.set(this.set); this.fold(this.isEven);
	}
	private async choose(next: HistoryDiffOptions): Promise<void> {
		for (const [key, value] of comparisonWrites(this.read(), next)) {
			const uri = this.input?.modified.resource;
			if (key === comparisonSetting || !uri) await this.configuration.updateValue(key, value, ConfigurationTarget.USER); else await this.settings.updateValue(uri, key, value);
		}
	}
	/** Unchanged parts fold on both sides at once, so they have to be equally long; empty lines and imports that are left out can change that. */
	private fold(isEven: boolean): void { this.isEven = isEven; this.control?.updateOptions({ hideUnchangedRegions: { enabled: this.set.folded && isEven } }); }

	private side(isRight: boolean, end: string): CompareSide {
		const own = isRight ? this.input?.modified : this.input?.original, other = isRight ? this.input?.original : this.input?.modified;
		return { ...comparedName(own?.resource, other?.resource, this.input?.getPreferredName() ?? '', isRight, (uri, relative) => this.labels.getUriLabel(uri, { relative })), isLocked: !!own?.isReadonly() && own.resource?.scheme !== 'rocketbrain-no-revision', end };
	}

	private show(): void {
		const model = this.control?.getModel(), place = this.place(); if (!this.input || !model || !place) { this.bar.show(undefined); return; }
		const ends = [model.original.getEOL(), model.modified.getEOL()].map(end => end === '\r\n' ? 'CRLF' : 'LF'), differ = ends[0] !== ends[1], isSame = !!this.control?.getDiffComputationResult()?.identical;
		// The files behind the comparison are told for the tab in front.
		if (this.editors.activeEditorPane === this.pane) {
			const [hasPrevious, hasNext, text] = [...fileKeys].map(key => this.context.getContextKeyValue(key)); this.files = hasPrevious || hasNext ? { text: typeof text === 'string' ? text : '', hasPrevious: !!hasPrevious, hasNext: !!hasNext } : undefined;
		}
		const has = (by: 1 | -1) => !!changeBeside(this.changes ?? [], place.side, place.line, place.lines, by);
		this.bar.show({ left: this.side(false, differ ? ends[0] : ''), right: this.side(true, differ ? ends[1] : ''), count: this.changes?.length, ...(isSame ? { same: differ ? 'ends' : 'all' } : {}), hasPrevious: has(-1), hasNext: has(1),
			hasSource: !!(comparedFile(this.input.original.resource) ?? comparedFile(this.input.modified.resource)), canSwap: this.canSwap(), ...(this.files ? { files: this.files } : {}) });
	}

	private fit(): void { if (this.size.height) this.control?.layout(this.inner(this.size)); }

	/** The window of the pane. One that Code OSS opened for the tab alone gets the styles of the main one. */
	private dressed(): HTMLElement {
		const root = this.parent.closest<HTMLElement>('.monaco-workbench'); if (!root) return this.parent;
		dressWindow(root, mainWindow.document.querySelector<HTMLElement>('.monaco-workbench')); return root;
	}
}
const fileKeys = new Set(['rocketbrain.vcs.comparePrevious', 'rocketbrain.vcs.compareNext', 'rocketbrain.vcs.compareFiles']);

// F7, Shift+F7, F4 and Ctrl+Shift+D of a comparison (desktop/keyboard-defaults.cjs). A comparison without these tools leaves the arrows to Code OSS.
// Reformat Code says how many lines it changed (rocketbrainFileActions.ts).
CommandsRegistry.registerCommand('rocketbrain.desktop.changedLineCount', (_accessor: ServicesAccessor, before: string[], after: string[]) => changedLineCount(before, after));
const compareCommand = (id: string, run: (tab: CompareTab) => void, otherwise?: string) => CommandsRegistry.registerCommand(id, (accessor: ServicesAccessor) => {
	const pane = accessor.get(IEditorService).activeEditorPane, tab = pane && compareTabs.get(pane);
	return tab ? run(tab) : otherwise ? accessor.get(ICommandService).executeCommand(otherwise) : undefined;
});
compareCommand('rocketbrain.desktop.compareNext', tab => tab.step(1), 'workbench.action.compareEditor.nextChange');
compareCommand('rocketbrain.desktop.comparePrevious', tab => tab.step(-1), 'workbench.action.compareEditor.previousChange');
compareCommand('rocketbrain.desktop.compareSource', tab => { void tab.source(); });
compareCommand('rocketbrain.desktop.compareOptions', tab => tab.settingsMenu());
