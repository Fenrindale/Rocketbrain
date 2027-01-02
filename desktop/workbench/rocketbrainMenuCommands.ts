import { getZoomLevel, onDidChangeZoomLevel } from '../../base/browser/browser.js';
import { StandardKeyboardEvent } from '../../base/browser/keyboardEvent.js';
import type { URI } from '../../base/common/uri.js';
import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { EditorExtensionsRegistry } from '../../editor/browser/editorExtensions.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { EditorZoom } from '../../editor/common/config/editorZoom.js';
import { ILanguageService } from '../../editor/common/languages/language.js';
import { EndOfLineSequence, TextDirection } from '../../editor/common/model.js';
import type { ITextModel } from '../../editor/common/model.js';
import { getIconClasses } from '../../editor/common/services/getIconClasses.js';
import { IModelService } from '../../editor/common/services/model.js';
import { FoldingController } from '../../editor/contrib/folding/browser/folding.js';
import { MenuRegistry } from '../../platform/actions/common/actions.js';
import { CommandsRegistry, ICommandService } from '../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { ContextKeyExpr, IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';
import { CloseDirection } from '../common/editor.js';
import type { EditorInput } from '../common/editor/editorInput.js';
import { ISCMService } from '../contrib/scm/common/scm.js';
import { IDecorationsService } from '../services/decorations/common/decorations.js';
import { GroupDirection, IEditorGroupsService } from '../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { ProgressService } from '../services/progress/browser/progressService.js';
import { EncodingMode, ITextFileService } from '../services/textfile/common/textfiles.js';
import { reformatCode } from './rocketbrainFileActions.js';
import { encodeMarkup } from './rocketbrainMarkupWindows.js';
import { connectAskWindows } from './rocketbrainAskWindows.js';
import { connectCompletionKeys } from './rocketbrainCompletionKeys.js';
import { connectEditKeys } from './rocketbrainEditKeys.js';
import { connectSmartKeys } from './rocketbrainSmartKeys.js';
import { datagripMainMenuSpec, intellijMainMenuSpec, type MainMenuSpecRow } from './rocketbrainTitlebarMenu.js';
import { databaseNewList } from './rocketbrainDatabaseTreeMenu.js';
import type { DatabaseNewRow } from './rocketbrainDatabaseTreeMenu.js';
import { databaseViewOptionRows, showKindFilter } from './rocketbrainDatabaseExplorer.js';
import type { ExplorerOptions } from './rocketbrainDatabaseExplorer.js';
import { keepToolWindowFocus, showRecordedMenu, treeRowPlace } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';
import { databaseQuickActions, databaseRowKind } from './rocketbrainTreeKeys.js';
import { toolPlaces } from './rocketbrainToolWindowHalves.js';
import type { ToolPlaceName } from './rocketbrainToolWindowHalves.js';

// BEGIN ROCKETBRAIN MENU COMMANDS
// The main menu rows of IntelliJ IDEA and DataGrip that Code OSS has no command for: the active tool window, the editor tabs, the
// active editor, line separators and the BOM, Power Save Mode, the Presentation Assistant, the process window and the rest.

type Side = 'left' | 'right' | 'bottom';
export interface ActiveTool {
	readonly id?: string;
	readonly element: HTMLElement;
	readonly side: Side;
	// Project has views in place of tabs, and a run has more rows than other tabs.
	readonly kind: 'project' | 'run' | 'other';
	readonly viewMode: string;
	readonly viewModes: readonly string[];
	setViewMode(mode: string): unknown;
	/** Where it stands, and another place for it: Left Top, Left Bottom, Bottom Left, Bottom Right, Right Bottom or Right Top. */
	readonly place?: ToolPlaceName;
	move(place: ToolPlaceName): unknown;
	hide(): unknown;
}
export interface MenuCommandsHost {
	readonly root: HTMLElement;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	say(message: string, choices?: { label: string; run(): void }[]): void;
	tool(): ActiveTool | undefined;
	// The tool window that was active last, while it is shown.
	lastTool(): ActiveTool | undefined;
	sides(): { left: boolean; right: boolean };
	hideSide(side: 'left' | 'right'): void;
	maximize(side: Side): void;
	list(point: { x: number; y: number }, label: string, rows: { title: string; checked?: boolean; start?: boolean; run(): void }[]): void;
	closeFirstNotification(): void;
	// The zoom of the window, which the View menu names, changed.
	zoomed(): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
}

// ----- Words, folds and lines

// The words Cyclic Expand Word goes through: those before the caret from the nearest on, then those after it, then the other
// texts. Backward starts after the caret.
export function expandWords(before: string, after: string, others: readonly string[], prefix: string, backward = false): string[] {
	const words = (text: string) => (text.match(/[\p{L}\p{N}_$]+/gu) ?? []).filter(word => word.length > prefix.length && word.startsWith(prefix));
	const near = words(before).reverse(), far = words(after);
	return [...new Set([...backward ? [...far, ...near] : [...near, ...far], ...others.flatMap(words)])];
}

// The declarations around a line whose own line is above the first shown one, from the innermost to the outermost.
export interface DeclarationLine { readonly selectionRange: { startLineNumber: number }; readonly range: { startLineNumber: number; endLineNumber: number }; readonly children?: readonly DeclarationLine[] }
export function hiddenDeclarations(symbols: readonly DeclarationLine[], line: number, first: number): number[] {
	const found: number[] = [], visit = (list: readonly DeclarationLine[]) => {
		for (const symbol of list) if (symbol.range.startLineNumber <= line && line <= symbol.range.endLineNumber) {
			if (symbol.selectionRange.startLineNumber < first) found.unshift(symbol.selectionRange.startLineNumber);
			visit(symbol.children ?? []);
		}
	};
	visit(symbols);
	return [...new Set(found)];
}

// The direction of a line by its first letter that has one.
export const firstDirection = (text: string): 'ltr' | 'rtl' | undefined => {
	const letter = /[\p{L}]/u.exec(text)?.[0];
	return letter === undefined ? undefined : /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u.test(letter) ? 'rtl' : 'ltr';
};

// ----- Background work

// Code OSS shows each task where its caller asked for it and keeps no list. Every task goes through one method of one class.
export interface BackgroundJob { title: string; message: string; percent?: number; cancel?: () => void }
export const backgroundJobs = new Set<BackgroundJob>();
let jobsChanged: ((job: BackgroundJob, began: boolean) => void) | undefined;
let following = false;
export function followProgress(service: { withProgress(options: any, task: (progress: any) => Promise<unknown>, cancelled?: (choice?: number) => void): Promise<unknown> }): void {
	if (following) return;
	following = true;
	const own = service.withProgress;
	service.withProgress = function (this: unknown, options, task, cancelled) {
		return own.call(this, options, async progress => {
			const job: BackgroundJob = { title: typeof options?.title === 'string' ? options.title : '', message: '', ...options?.cancellable && cancelled ? { cancel: () => cancelled() } : {} };
			backgroundJobs.add(job); jobsChanged?.(job, true);
			try {
				return await task({ report: (step: { message?: string; increment?: number }) => {
					if (step?.message !== undefined) job.message = step.message;
					if (typeof step?.increment === 'number') job.percent = Math.min(100, (job.percent ?? 0) + step.increment);
					progress.report(step); jobsChanged?.(job, false);
				} });
			} finally { backgroundJobs.delete(job); jobsChanged?.(job, false); }
		}, cancelled);
	};
}

// ----- The commands

// The context keys and commands of the tool windows whose tabs are in a web page, by the window.
const pageTabWindows: Record<string, string> = { 'workbench.view.extension.rocketbrain-java-documentation': 'rocketbrain.java.documentation',
	'workbench.view.extension.rocketbrain-db-documentation': 'rocketbrain.sql.documentation' };

const powerSaving: Readonly<Record<string, unknown>> = { 'editor.semanticHighlighting.enabled': false, 'editor.inlayHints.enabled': 'off', 'editor.codeLens': false,
	'editor.occurrencesHighlight': 'off', 'editor.lightbulb.enabled': 'off', 'problems.visibility': false };
const autoShowKey = 'rocketbrain.workbench.processes.autoShow', assistantKey = 'rocketbrain.workbench.presentationAssistant', quietPowerKey = 'rocketbrain.workbench.powerSave.quiet',
	directionKey = 'rocketbrain.workbench.textDirection';
const directions = ['content', 'ltr', 'rtl'] as const;
// Moving, typing and the keys of lists and fields say nothing about what the program can do.
const quietCommands = /^(?:cursor|delete(?:Left|Right|All|Word)|type$|tab$|outdent$|scroll|list\.|quickInput\.|selectNext|selectPrev|acceptSelected|hideSuggest|lineBreak|noop|removeSecondaryCursors|cancelSelection|closeFind|notebook\.cell\.quitEdit)/;

export function connectMenuCommands(host: MenuCommandsHost) {
	const drops: { dispose(): void }[] = [], touched = new Map<string, URI>();
	let services: { models: IModelService; languages: ILanguageService; decorations: IDecorationsService } | undefined;
	let shut: (() => void) | undefined, changed: (() => void) | undefined, lastSide: 'left' | 'right' = 'left';
	const shown = (element: HTMLElement) => element.getClientRects().length > 0;

	// The tabs in the header of the active tool window.
	const tabs = (tool = host.tool()): HTMLElement[] => {
		for (const list of tool?.element.querySelectorAll<HTMLElement>('[role="tablist"]') ?? []) {
			const found = shown(list) ? [...list.querySelectorAll<HTMLElement>('[role="tab"]')].filter(shown) : [];
			if (found.length) return found;
		}
		return [];
	};
	const chosen = (tab: HTMLElement) => tab.getAttribute('aria-selected') === 'true';
	// A pinned tab has a pin where the others have the cross; it closes like a tab pressed with the middle button.
	const cross = (tab: HTMLElement) => tab.querySelector<HTMLElement>('.codicon-close, [aria-label^="Close"], .rb-tab-pinned') ?? undefined;
	const shutTab = (tab: HTMLElement) => { const button = cross(tab)!; if (button.classList.contains('rb-tab-pinned')) tab.dispatchEvent(new MouseEvent('mousedown', { button: 1, bubbles: true, cancelable: true })); else button.click(); };
	// The Documentation tool window draws its tabs in a web page: it tells their number in a context key and has commands for them
	// (docs/desktop-04520-run-menu-by-sql-editor.md).
	let tabCount = (_prefix: string) => 0;
	const pageTabs = (tool = host.tool()) => tool?.id ? pageTabWindows[tool.id] : undefined;
	const step = (by: 1 | -1) => {
		const page = pageTabs(); if (page) return void host.run(page + (by === 1 ? 'NextTab' : 'PreviousTab'));
		if (host.tool()?.kind === 'project') return void host.run(by === 1 ? 'rocketbrain.project.nextView' : 'rocketbrain.project.previousView');
		const all = tabs(), at = all.findIndex(chosen); if (all.length > 1) all[(Math.max(0, at) + by + all.length) % all.length].click();
	};
	// From the editor, IntelliJ IDEA 2026.3 closes the chosen tab of the tool window that was active last, and hides that
	// window when the tab cannot be closed, as Project's (_local/qa-0343/observed.md).
	const closeActiveTab = () => {
		if (host.tool()) return closeTabs('active');
		const last = host.lastTool(), page = pageTabs(last); if (page && tabCount(page)) return void host.run(page + 'CloseTab');
		const open = last && tabs(last).find(tab => chosen(tab) && cross(tab));
		if (open) shutTab(open); else last?.hide(); return undefined;
	};
	const closeTabs = async (which: 'active' | 'others' | 'all') => {
		const page = pageTabs(); if (page) return void host.run(page + { active: 'CloseTab', others: 'CloseOthers', all: 'CloseAll' }[which]);
		const tool = host.tool();
		// A closed tab draws the strip again, so the next one is looked up each time.
		for (let turns = 0; turns < 60; turns++) {
			const next = tabs().find(tab => cross(tab) && (which === 'all' || chosen(tab) === (which === 'active')));
			if (!next) return;
			shutTab(next); if (tool) keepToolWindowFocus(tool.element);
			if (which === 'active') return;
			await new Promise(done => setTimeout(done, 20));
		}
	};
	const tabName = (tab: HTMLElement) => tab.querySelector('.rb-terminal-tab-label, .rb-problems-tab-label')?.textContent?.trim() || tab.getAttribute('aria-label') || tab.textContent?.trim() || '';

	const start = (accessor: ServicesAccessor) => {
		if (changed) return;
		followProgress(ProgressService.prototype as unknown as Parameters<typeof followProgress>[0]);
		const contexts = accessor.get(IContextKeyService), settings = accessor.get(IConfigurationService), editors = accessor.get(IEditorService), groups = accessor.get(IEditorGroupsService),
			texts = accessor.get(ITextFileService), code = accessor.get(ICodeEditorService), keys = accessor.get(IKeybindingService), commands = accessor.get(ICommandService), scm = accessor.get(ISCMService);
		services = { models: accessor.get(IModelService), languages: accessor.get(ILanguageService), decorations: accessor.get(IDecorationsService) };
		const document = host.root.ownerDocument, view = document.defaultView!;
		const create = (tag: string, className: string, text?: string): HTMLElement => { const element = document.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element; };
		const context = {
			tool: contexts.createKey<boolean>('rocketbrain.tool.active', false), last: contexts.createKey<boolean>('rocketbrain.tool.last', false), tabs: contexts.createKey<number>('rocketbrain.tool.tabs', 0), closable: contexts.createKey<number>('rocketbrain.tool.closable', 0),
			side: contexts.createKey<boolean>('rocketbrain.tool.side', false), place: contexts.createKey<string>('rocketbrain.tool.place', ''), kind: contexts.createKey<string>('rocketbrain.tool.kind', ''), mode: contexts.createKey<string>('rocketbrain.tool.viewMode', ''), modes: contexts.createKey<string>('rocketbrain.tool.viewModes', ''), lines: contexts.createKey<boolean>('rocketbrain.view.lineNumbers', true), gutter: contexts.createKey<boolean>('rocketbrain.view.gutterIcons', true),
			guides: contexts.createKey<boolean>('rocketbrain.view.indentGuides', true), bom: contexts.createKey<'yes' | 'no' | ''>('rocketbrain.file.bom', ''), power: contexts.createKey<boolean>('rocketbrain.powerSave', false),
			assistant: contexts.createKey<boolean>('rocketbrain.presentationAssistant', false), auto: contexts.createKey<boolean>('rocketbrain.processes.autoShow', false), direction: contexts.createKey<string>('rocketbrain.textDirection', 'content'),
		};
		const on = (id: string, title: string, run: (...args: any[]) => unknown, precondition?: string, toggled?: string) => {
			const when = (text: string | undefined) => text === undefined ? undefined : ContextKeyExpr.deserialize(text);
			drops.push(CommandsRegistry.registerCommand(id, (_accessor, ...args) => run(...args)), MenuRegistry.addCommand({ id, title, ...precondition ? { precondition: when(precondition) } : {}, ...toggled ? { toggled: when(toggled) } : {} }));
		};
		const listen = (target: EventTarget, type: string, run: (event: any) => void) => { target.addEventListener(type, run, true); drops.push({ dispose: () => target.removeEventListener(type, run, true) }); };

		// ----- The active tool window
		changed = () => {
			const tool = host.tool(), page = pageTabs(tool), own = tool && !page ? tabs() : [], { left, right } = host.sides();
			if (tool && tool.side !== 'bottom') lastSide = tool.side;
			context.tool.set(!!tool); context.last.set(!tool && !!host.lastTool()); context.tabs.set(page ? tabCount(page) : own.length); context.closable.set(page ? tabCount(page) : own.filter(cross).length); context.side.set(left || right); context.place.set(tool?.place ?? '');
			context.kind.set(tool?.kind ?? ''); context.mode.set(tool?.viewMode ?? ''); context.modes.set(tool?.viewModes.join(' ') ?? '');
		};
		tabCount = prefix => Number(contexts.getContextKeyValue(prefix + 'TabCount') ?? 0);
		const counts = new Set(Object.values(pageTabWindows).map(prefix => prefix + 'TabCount'));
		drops.push(contexts.onDidChangeContext(event => { if (event.affectsSome(counts)) changed?.(); }));
		// What a click or Alt leads to may be the menu, so the rows are judged before it opens.
		listen(view, 'pointerdown', () => changed?.()); listen(view, 'keydown', event => { if (event.key === 'Alt' || event.key === 'F10') changed?.(); });
		// A click on the editor is judged while the focus is still in the tool window; the keys of the editor are judged once it has the focus.
		listen(view, 'focusin', () => changed?.());
		// The cross of a tab and the middle button take the tab away, and the focus with it.
		for (const type of ['click', 'mousedown']) listen(view, type, event => { const tool = (event.target as HTMLElement | null)?.closest?.('.rb-terminal-tab') && host.tool(); if (tool) setTimeout(() => keepToolWindowFocus(tool.element)); });
		on('rocketbrain.desktop.tool.hideSide', 'Hide Side Tool Windows', () => { const sides = host.sides(), side = sides[lastSide] ? lastSide : sides.left ? 'left' : 'right'; if (sides[side]) host.hideSide(side); }, 'rocketbrain.tool.side');
		on('rocketbrain.desktop.tool.maximize', 'Maximize Tool Window', () => { const tool = host.tool(); if (tool) host.maximize(tool.side); }, 'rocketbrain.tool.active');
		on('rocketbrain.desktop.tool.nextTab', 'Select Next Tool Window Tab', () => step(1), 'rocketbrain.tool.active');
		on('rocketbrain.desktop.tool.previousTab', 'Select Previous Tool Window Tab', () => step(-1), 'rocketbrain.tool.active');
		on('rocketbrain.desktop.tool.closeTab', 'Close Active Tool Window Tab', () => closeActiveTab(), 'rocketbrain.tool.active || rocketbrain.tool.last');
		on('rocketbrain.desktop.tool.closeOtherTabs', 'Close Other Tool Window Tabs', () => closeTabs('others'), 'rocketbrain.tool.closable > 1');
		on('rocketbrain.desktop.tool.closeAllTabs', 'Close All Tool Window Tabs', () => closeTabs('all'), 'rocketbrain.tool.closable > 0');
		for (const [mode, title] of [['dock-pinned', 'Dock Pinned'], ['dock-unpinned', 'Dock Unpinned'], ['undock', 'Undock'], ['float', 'Float'], ['window', 'Window']] as const)
			on(`rocketbrain.desktop.tool.viewMode.${mode}`, `Tool Window View Mode: ${title}`, () => host.tool()?.setViewMode(mode), `rocketbrain.tool.viewModes =~ /(?:^| )${mode}(?: |$)/`, `rocketbrain.tool.viewMode == '${mode}'`);
		for (const place of Object.keys(toolPlaces) as ToolPlaceName[]) on(`rocketbrain.desktop.tool.move.${place[0].toLowerCase()}${place.slice(1).replace(' ', '')}`, `Move Tool Window to ${place}`, () => host.tool()?.move(place), `rocketbrain.tool.active && rocketbrain.tool.place != '${place}'`);
		// The places and the splits of the originals that Code OSS has no room for.
		on('rocketbrain.desktop.tool.none', 'Tool Window', () => undefined, 'false');
		on('rocketbrain.desktop.tool.tabList', 'Show List of Tool Window Tabs', async () => {
			const page = pageTabs(), tool = host.tool();
			if (page && tool) {
				const rows = await host.run<{ id?: number; title: string; shown: boolean }[]>(page + 'TabList'), box = tool.element.getBoundingClientRect(); if ((rows?.length ?? 0) < 2) return;
				// Below the chosen tab of the title.
				const tab = tool.element.querySelector('.rb-terminal-tab.rb-selected')?.getBoundingClientRect();
				return host.list({ x: tab?.left ?? box.left + 7, y: (tab?.bottom ?? tool.element.querySelector('.composite.title')?.getBoundingClientRect().bottom ?? box.top) + 2 }, 'Tabs',
					rows!.map(row => ({ title: row.title, checked: row.shown, start: row.shown, run: () => void host.run(page + 'ShowTab', { id: row.id }) })));
			}
			if (host.tool()?.kind === 'project') return void host.run('rocketbrain.desktop.showProjectViewList');
			const all = tabs(); if (!all.length) return;
			const box = (all.find(chosen) ?? all[0]).getBoundingClientRect();
			host.list({ x: box.left, y: box.bottom + 2 }, 'Tabs', all.map(tab => ({ title: tabName(tab), checked: chosen(tab), start: chosen(tab), run: () => tab.click() })));
		}, "rocketbrain.tool.tabs > 0 || rocketbrain.tool.kind == 'project'");

		// ----- Editor tabs and splits
		on('rocketbrain.desktop.editors.closeAll', 'Close All Tabs', () => groups.activeGroup.closeAllEditors(), 'editorIsOpen');
		on('rocketbrain.desktop.editors.closeUnpinned', 'Close All but Pinned', () => groups.activeGroup.closeAllEditors({ excludeSticky: true }), 'editorIsOpen');
		on('rocketbrain.desktop.editors.closeReadOnly', 'Close All Read-Only', () => { const group = groups.activeGroup; return group.closeEditors(group.editors.filter(editor => editor.isReadonly())); }, 'editorIsOpen');
		// A row of the tab menu gets the tab it was opened on as (resource, { groupId, editorIndex }); elsewhere the active tab counts
		// (docs/desktop-03620-editor-tab-rows.md).
		const tabOf = (args: unknown[]) => {
			const at = args.find((arg): arg is { groupId: number; editorIndex?: number } => typeof (arg as { groupId?: unknown } | undefined)?.groupId === 'number');
			const group = (at ? groups.getGroup(at.groupId) : undefined) ?? groups.activeGroup;
			return { group, editor: (typeof at?.editorIndex === 'number' ? group.getEditorByIndex(at.editorIndex) : group.activeEditor) ?? undefined };
		};
		for (const [way, direction] of [['Left', CloseDirection.LEFT], ['Right', CloseDirection.RIGHT]] as const) on(`rocketbrain.desktop.tabs.close${way}`, `Close Tabs to the ${way}`, (...args) => {
			const { group, editor } = tabOf(args);
			return editor && group.closeEditors({ direction, except: editor, excludeSticky: true });
		}, 'editorIsOpen');
		// Unmodified are the tabs whose files Version Control shows no change for; a pinned tab and one with unsaved edits stay.
		on('rocketbrain.desktop.tabs.closeUnmodified', 'Close Unmodified Tabs', (...args) => {
			const { group } = tabOf(args), changed = new Set<string>();
			for (const repository of scm.repositories) for (const resources of repository.provider.groups) for (const resource of resources.resources) changed.add(resource.sourceUri.toString());
			const unmodified = (editor: EditorInput) => !group.isSticky(editor) && !editor.isDirty() && !(editor.resource && changed.has(editor.resource.toString()));
			return group.closeEditors(group.editors.filter(unmodified));
		}, 'editorIsOpen');
		// The tab leaves for a new split beside its own group; with one tab there is nothing to split, as in both originals.
		for (const [way, direction] of [['Right', GroupDirection.RIGHT], ['Down', GroupDirection.DOWN]] as const) on(`rocketbrain.desktop.tabs.splitAndMove${way}`, `Split and Move ${way}`, (...args) => {
			const { group, editor } = tabOf(args);
			if (!editor || group.count < 2) return;
			const split = groups.addGroup(group, direction);
			group.moveEditor(editor, split);
			split.focus();
		}, 'editorIsOpen');
		const stretch = (way: 'up' | 'down' | 'left' | 'right') => {
			// The line between two splits goes 50 pixels that way, whichever of the two is active.
			const active = groups.activeGroup, size = groups.getSize(active), side = way === 'left' || way === 'right', forward = way === 'right' || way === 'down';
			const after = groups.findGroup({ direction: side ? GroupDirection.RIGHT : GroupDirection.DOWN }, active), before = groups.findGroup({ direction: side ? GroupDirection.LEFT : GroupDirection.UP }, active);
			if (!after && !before) return;
			const by = (after ? forward : !forward) ? 50 : -50;
			groups.setSize(active, side ? { width: size.width + by, height: size.height } : { width: size.width, height: size.height + by });
		};
		for (const [way, name] of [['up', 'Top'], ['left', 'Left'], ['down', 'Bottom'], ['right', 'Right']] as const) on(`rocketbrain.desktop.editors.stretch.${way}`, `Stretch Editor to ${name}`, () => stretch(way), 'multipleEditorGroups');

		// ----- The active editor
		interface Look { lines?: boolean; gutter?: boolean; guides?: boolean; grown?: number }
		const looks = new Map<string, Look>(), dressed = new WeakSet<object>();
		const active = (): ICodeEditor | undefined => code.getActiveCodeEditor() ?? code.getFocusedCodeEditor() ?? undefined;
		const name = (editor: ICodeEditor | undefined) => editor?.getModel()?.uri.toString();
		const dress = () => {
			const editor = active(), key = name(editor), look = key ? looks.get(key) : undefined, model = editor?.getModel();
			const own = (model ? settings.getValue<any>('editor', { resource: model.uri }) : undefined) ?? {}, lines = own.lineNumbers !== 'off', guides = own.guides?.indentation !== false;
			context.lines.set(look?.lines ?? lines); context.gutter.set(look?.gutter ?? own.glyphMargin !== false); context.guides.set(look?.guides ?? guides);
			if (!editor || !look && !dressed.has(editor)) return;
			dressed.add(editor);
			// A line height in pixels grows with the font; 0 and a factor follow it by themselves.
			const size = Math.max(4, Math.min(72, (own.fontSize ?? 14) + (look?.grown ?? 0))), height = own.lineHeight > 8 ? Math.round(own.lineHeight * size / (own.fontSize ?? 14)) : own.lineHeight ?? 0;
			editor.updateOptions({ lineNumbers: (look?.lines ?? lines) ? lines ? own.lineNumbers ?? 'on' : 'on' : 'off', glyphMargin: look?.gutter ?? own.glyphMargin !== false,
				guides: { ...own.guides, indentation: look?.guides ?? guides }, fontSize: size, lineHeight: height });
		};
		const change = (make: (look: Look) => void) => { const key = name(active()); if (!key) return; const look = looks.get(key) ?? {}; make(look); looks.set(key, look); dress(); };
		on('rocketbrain.desktop.editor.lineNumbers', 'Show Line Numbers', () => change(look => { look.lines = !context.lines.get(); }), 'editorIsOpen', 'rocketbrain.view.lineNumbers');
		on('rocketbrain.desktop.editor.gutterIcons', 'Show Gutter Icons', () => change(look => { look.gutter = !context.gutter.get(); }), 'editorIsOpen', 'rocketbrain.view.gutterIcons');
		on('rocketbrain.desktop.editor.indentGuides', 'Show Indent Guides', () => change(look => { look.guides = !context.guides.get(); }), 'editorIsOpen', 'rocketbrain.view.indentGuides');
		on('rocketbrain.desktop.editor.increaseFont', 'Increase Font Size', () => change(look => { look.grown = Math.min(58, (look.grown ?? 0) + 1); }), 'editorIsOpen');
		on('rocketbrain.desktop.editor.decreaseFont', 'Decrease Font Size', () => change(look => { look.grown = Math.max(-10, (look.grown ?? 0) - 1); }), 'editorIsOpen');
		// Appearance > Breadcrumbs of the gutter works on the language of the active editor (IntelliJ IDEA 2026.3, _local/qa-0349/observed.md):
		// Top and Bottom show its breadcrumbs at that place, Don't Show hides them, and the checked row says which is in force. The place is
		// one for all languages, as on Editor > General > Breadcrumbs.
		const crumbs = contexts.createKey<string>('rocketbrain.view.breadcrumbs', '');
		const language = () => active()?.getModel()?.getLanguageId();
		const readCrumbs = () => {
			const id = language(), shown = id !== undefined && settings.getValue('breadcrumbs.enabled') !== false && settings.getValue('rocketbrain.editor.breadcrumbs', { overrideIdentifier: id }) === true;
			crumbs.set(!id ? '' : !shown ? 'off' : settings.getValue('rocketbrain.editor.breadcrumbsPlacement') === 'top' ? 'top' : 'bottom');
		};
		const placeCrumbs = async (place: 'top' | 'bottom' | 'off') => {
			const id = language(); if (!id) return;
			if (place !== 'off') {
				await settings.updateValue('rocketbrain.editor.breadcrumbsPlacement', place, ConfigurationTarget.USER);
				// Show breadcrumbs of the Settings page is the switch over all languages; a place chosen here turns it on.
				if (settings.getValue('breadcrumbs.enabled') === false) await settings.updateValue('breadcrumbs.enabled', true, ConfigurationTarget.USER);
			}
			// Hidden is the default, so Don't Show takes the language's own value away, as clearing its box on the Settings page does.
			await settings.updateValue('rocketbrain.editor.breadcrumbs', place === 'off' ? undefined : true, { overrideIdentifier: id }, ConfigurationTarget.USER);
			readCrumbs();
		};
		on('rocketbrain.desktop.editor.breadcrumbs.top', 'Top', () => placeCrumbs('top'), 'editorIsOpen', 'rocketbrain.view.breadcrumbs == top');
		on('rocketbrain.desktop.editor.breadcrumbs.bottom', 'Bottom', () => placeCrumbs('bottom'), 'editorIsOpen', 'rocketbrain.view.breadcrumbs == bottom');
		on('rocketbrain.desktop.editor.breadcrumbs.hide', "Don't Show", () => placeCrumbs('off'), 'editorIsOpen', 'rocketbrain.view.breadcrumbs == off');
		on('rocketbrain.desktop.editor.resetFonts', 'Reset Font Size in All Editors', () => { EditorZoom.setZoomLevel(0); for (const look of looks.values()) delete look.grown; dress(); });

		for (const level of [1, 2, 3, 4, 5]) {
			on(`rocketbrain.desktop.fold.toLevel${level}`, `Expand to Level ${level}`, async () => { await host.run('editor.foldRecursively'); await host.run('editor.unfold', { levels: level, direction: 'down' }); }, 'editorIsOpen');
			on(`rocketbrain.desktop.fold.allToLevel${level}`, `Expand All to Level ${level}`, async () => {
				// What lies deeper is folded too, the method of the caret included.
				const editor = active(), folds = editor && await FoldingController.get(editor)?.getFoldingModel();
				folds?.toggleCollapseState(folds.getRegionsInside(null, (region, depth) => region.isCollapsed !== depth > level));
			}, 'editorIsOpen');
		}
		// The commands of Code OSS for the layout and the imports do nothing at all in an editor that knows nobody for them, as while the Java
		// engine is off or still starting. The extension says why, and answers whether it did.
		const known = (key: string): unknown => active()?.invokeWithinContext((accessor: ServicesAccessor) => accessor.get(IContextKeyService).getContextKeyValue(key));
		const isMissing = async (isThere: boolean, what?: string) => !isThere && await host.run('rocketbrain.editor.missingEngine', what).catch(() => false) === true;
		const isFormatted = () => known('editorHasDocumentFormattingProvider') === true, isOrganized = () => /(?:^|\s)source\.organizeImports\b/.test(String(known('supportedCodeAction') ?? ''));
		// The menu row works on the whole file when nothing is selected, as the key does.
		const reformat = reformatCode({ editor: active, run: (id, ...args) => host.run(id, ...args), setting: key => settings.getValue(key), count: (before, after) => host.run<number>('rocketbrain.desktop.changedLineCount', before, after), say: lines => void host.run('rocketbrain.desktop.editorHint', { lines, isNote: true }).catch(() => undefined) });
		on('rocketbrain.desktop.reformat', 'Reformat Code', async () => { if (isFormatted()) await reformat(); else if (!await isMissing(false)) await host.run(active()?.getSelection()?.isEmpty() === false ? 'editor.action.formatSelection' : 'editor.action.formatDocument'); }, 'editorIsOpen && !activeEditorIsReadonly');
		on('rocketbrain.desktop.optimizeImports', 'Optimize Imports', async () => { if (!await isMissing(isOrganized(), 'imports')) await host.run('editor.action.organizeImports'); }, 'editorIsOpen && !activeEditorIsReadonly');
		// Reformat File… asks before its window opens.
		drops.push(CommandsRegistry.registerCommand('rocketbrain.desktop.missingFormatter', () => isMissing(isFormatted())));

		// ----- The file of the editor
		on('rocketbrain.desktop.saveAll', 'Save All', () => host.run('workbench.action.files.saveFiles'));
		const separators = (kind: EndOfLineSequence) => {
			const editor = active(), model = editor?.getModel(); if (!model || editors.activeEditor?.isReadonly()) return;
			model.pushStackElement(); model.pushEOL(kind); model.pushStackElement();
		};
		on('rocketbrain.desktop.file.crlf', 'CRLF Line Separators', () => separators(EndOfLineSequence.CRLF), 'editorIsOpen && !activeEditorIsReadonly');
		on('rocketbrain.desktop.file.lf', 'LF Line Separators', () => separators(EndOfLineSequence.LF), 'editorIsOpen && !activeEditorIsReadonly');
		const file = () => { const resource = editors.activeEditor?.resource; return resource ? texts.files.get(resource) : undefined; };
		const readBom = () => { const encoding = file()?.getEncoding(); context.bom.set(encoding === 'utf8bom' ? 'yes' : encoding === 'utf8' ? 'no' : ''); };
		const writeBom = async (encoding: 'utf8' | 'utf8bom') => { await file()?.setEncoding(encoding, EncodingMode.Encode); readBom(); };
		on('rocketbrain.desktop.file.addBom', 'Add BOM', () => writeBom('utf8bom'), 'rocketbrain.file.bom == no && !activeEditorIsReadonly');
		on('rocketbrain.desktop.file.removeBom', 'Remove BOM', () => writeBom('utf8'), 'rocketbrain.file.bom == yes && !activeEditorIsReadonly');
		drops.push(texts.files.onDidChangeEncoding(readBom));
		const visited = () => { dress(); readBom(); readCrumbs(); };
		// Show edited only of Recent Files: the files changed in this window, the last one first.
		const touch = (resource: URI) => { const key = resource.toString(); touched.delete(key); touched.set(key, resource); if (touched.size > 100) touched.delete(touched.keys().next().value!); };
		drops.push(texts.files.onDidChangeDirty(model => { if (model.isDirty()) touch(model.resource); }));
		drops.push(editors.onDidActiveEditorChange(visited), settings.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration('editor')) setTimeout(dress, 0);
			if (['breadcrumbs.enabled', 'rocketbrain.editor.breadcrumbs', 'rocketbrain.editor.breadcrumbsPlacement'].some(key => event.affectsConfiguration(key))) readCrumbs();
		}));

		// ----- Text
		const edit = (editor: ICodeEditor, range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }, text: string) => { editor.pushUndoStop(); editor.executeEdits('rocketbrain.menu', [{ range, text }]); editor.pushUndoStop(); };
		on('rocketbrain.desktop.encodeMarkup', 'Encode XML/HTML Special Characters', () => {
			const editor = active(), model = editor?.getModel(), selection = editor?.getSelection();
			if (!editor || !model || !selection || selection.isEmpty()) return;
			// The places are those of the whole text, so that tags and comments around the selection are seen.
			const text = model.getValue(), from = model.getOffsetAt(selection.getStartPosition()), to = model.getOffsetAt(selection.getEndPosition()), encoded = encodeMarkup(text, from, to, /^(?:html|vue)$/u.test(model.getLanguageId()));
			if (encoded !== text.slice(from, to)) edit(editor, selection, encoded); editor.setPosition(selection.getStartPosition());
		}, 'editorIsOpen && editorHasSelection && !activeEditorIsReadonly && editorLangId =~ /^(?:xml|html|xsl|jsp|svg|vue)$/');
		let cycle: { model: ITextModel; version: number; line: number; column: number; words: string[]; at: number; length: number } | undefined;
		const expandWord = (backward: boolean) => {
			const editor = active(), model = editor?.getModel(), caret = editor?.getPosition(); if (!editor || !model || !caret || editors.activeEditor?.isReadonly()) return;
			if (!cycle || cycle.model !== model || cycle.version !== model.getVersionId() || caret.lineNumber !== cycle.line || caret.column !== cycle.column + cycle.length) {
				const prefix = /[\p{L}\p{N}_$]+$/u.exec(model.getLineContent(caret.lineNumber).slice(0, caret.column - 1))?.[0] ?? ''; if (!prefix) return;
				const text = model.getValue(1), at = text.split('\n').slice(0, caret.lineNumber - 1).reduce((sum, line) => sum + line.length + 1, 0) + caret.column - 1;
				const others = [...new Set(code.listCodeEditors().map(other => other.getModel()))].filter((other): other is ITextModel => !!other && other !== model && other.getValueLength() < 2_000_000).map(other => other.getValue(1));
				const words = expandWords(text.slice(0, at - prefix.length), text.slice(at), others, prefix, backward); if (!words.length) return;
				// After the last word comes what was typed.
				cycle = { model, version: 0, line: caret.lineNumber, column: caret.column - prefix.length, words: [...words, prefix], at: -1, length: prefix.length };
			}
			cycle.at = cycle.at < 0 ? 0 : (cycle.at + (backward ? -1 : 1) + cycle.words.length) % cycle.words.length;
			const word = cycle.words[cycle.at];
			edit(editor, { startLineNumber: cycle.line, startColumn: cycle.column, endLineNumber: cycle.line, endColumn: cycle.column + cycle.length }, word);
			cycle.length = word.length; cycle.version = model.getVersionId(); editor.setPosition({ lineNumber: cycle.line, column: cycle.column + word.length });
		};
		on('rocketbrain.desktop.expandWord', 'Cyclic Expand Word', () => expandWord(false), 'editorIsOpen && !activeEditorIsReadonly');
		on('rocketbrain.desktop.expandWordBackward', 'Cyclic Expand Word (Backward)', () => expandWord(true), 'editorIsOpen && !activeEditorIsReadonly');
		on('rocketbrain.desktop.expandDocComments', 'Expand Doc Comments', async () => {
			const editor = active(), model = editor?.getModel(), folds = editor && await FoldingController.get(editor)?.getFoldingModel(); if (!editor || !model || !folds) return;
			const closed = [...Array(folds.regions.length).keys()].filter(at => folds.regions.isCollapsed(at) && model.getLineContent(folds.regions.getStartLineNumber(at)).trim().startsWith('/**'));
			if (closed.length) folds.toggleCollapseState(closed.map(at => folds.regions.toRegion(at)));
		}, 'editorIsOpen');
		on('rocketbrain.desktop.scrollWhileTyping', 'Scroll to Results During Typing', () => settings.updateValue('editor.find.cursorMoveOnType', settings.getValue('editor.find.cursorMoveOnType') === false, ConfigurationTarget.USER), undefined, 'config.editor.find.cursorMoveOnType');
		on('rocketbrain.desktop.commandCompletion', 'Enable Command Completion', () => settings.updateValue('rocketbrain.java.commandCompletion', settings.getValue('rocketbrain.java.commandCompletion') === false, ConfigurationTarget.USER), undefined, 'config.rocketbrain.java.commandCompletion');

		// The line of the caret goes to a third of the way down, where the originals put it (docs/desktop-04850-editor-keys.md).
		on('rocketbrain.desktop.scrollToCenter', 'Scroll to Center', () => {
			const editor = active(), caret = editor?.getPosition(); if (editor && caret) editor.setScrollTop(Math.max(0, editor.getTopForPosition(caret.lineNumber, caret.column) - Math.round(editor.getLayoutInfo().height / 3)));
		}, 'editorIsOpen');
		// Reformat on paste was the setting of Code OSS before 0.598.0, which lays out after the paste as a step of its own.
		if (settings.inspect?.('editor.formatOnPaste')?.userValue === true) {
			if (settings.inspect('rocketbrain.editor.smartKeys.reformatOnPaste').userValue === undefined) void settings.updateValue('rocketbrain.editor.smartKeys.reformatOnPaste', 'reformatBlock', ConfigurationTarget.USER);
			void settings.updateValue('editor.formatOnPaste', undefined, ConfigurationTarget.USER);
		}
		connectSmartKeys({ editors: code, active, run: (command, ...args) => host.run(command, ...args), setting: key => settings.getValue(key), context: key => contexts.getContextKeyValue(key), on, keep: item => { drops.push(item); } });
		connectAskWindows({ root: host.root, run: (command, ...args) => host.run(command, ...args), on });
		connectCompletionKeys({ editors: code, active, on, run: command => host.run(command), setting: key => settings.getValue(key), keep: item => { drops.push(item); } });
		connectEditKeys(accessor, { root: host.root, run: (command, ...args) => host.run(command, ...args), menu: (point, label, rows) => host.list(point, label, rows), keep: item => { drops.push(item); } });
		on('rocketbrain.desktop.goToEndpoint', 'Endpoint…', () => host.run('rocketbrain.desktop.searchEverywhereDialog', { tab: 'all', query: '/url ' }));

		// ----- The main toolbar and the status bar with the keyboard: the arrows and Tab go round, Escape returns to the editor
		const bars = {
			toolbar: () => [...host.root.querySelectorAll<HTMLElement>('.rb-workbench-button')].filter(button => button.offsetWidth > 0 && !(button as HTMLButtonElement).disabled && button.closest('.part.titlebar') && button.getAttribute('aria-label') !== 'Main Menu'),
			status: () => [...host.root.querySelectorAll<HTMLElement>('.part.statusbar .statusbar-item')].filter(item => item.offsetWidth > 0).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map(item => item.querySelector<HTMLElement>('a, [tabindex]')).filter((item): item is HTMLElement => !!item)
		};
		on('rocketbrain.desktop.focusMainToolbar', 'Focus Main Toolbar', () => bars.toolbar()[0]?.focus());
		on('rocketbrain.desktop.focusStatusBar', 'Focus Status Bar', () => bars.status()[0]?.focus());
		listen(host.root, 'keydown', (event: KeyboardEvent) => {
			if (event.ctrlKey || event.altKey || event.metaKey || !['ArrowLeft', 'ArrowRight', 'Tab', 'Escape'].includes(event.key)) return;
			const items = Object.values(bars).map(read => read()).find(list => list.includes(document.activeElement as HTMLElement)); if (!items) return;
			if (event.key === 'Escape') void host.run('workbench.action.focusActiveEditorGroup');
			else { const step = event.key === 'ArrowLeft' || event.key === 'Tab' && event.shiftKey ? -1 : 1; items[(items.indexOf(document.activeElement as HTMLElement) + step + items.length) % items.length].focus(); }
			event.preventDefault(); event.stopPropagation();
		});

		// Context Info: the line of the declaration around the caret that is scrolled out of sight. Again, it goes one further out.
		let hint: { element: HTMLElement; lines: number[]; at: number } | undefined;
		const dropHint = () => { hint?.element.remove(); hint = undefined; };
		on('rocketbrain.desktop.contextInfo', 'Context Info', async () => {
			const editor = active(), model = editor?.getModel(), caret = editor?.getPosition(); if (!editor || !model || !caret) return;
			const lines = hint?.lines ?? hiddenDeclarations(await host.run<DeclarationLine[]>('_executeDocumentSymbolProvider', model.uri) ?? [], caret.lineNumber, editor.getVisibleRanges()[0]?.startLineNumber ?? 1);
			const at = hint ? (hint.at + 1) % Math.max(1, lines.length) : 0, line = lines[at]; dropHint(); if (!line) return;
			const box = editor.getContainerDomNode().getBoundingClientRect(), left = editor.getLayoutInfo().contentLeft, element = create('div', 'rb-context-info monaco-editor'), text = create('span', 'rb-context-info-code'), font = editor.getDomNode();
			model.tokenization.forceTokenization(line);
			const tokens = model.tokenization.getLineTokens(line), content = model.getLineContent(line); let from = 0;
			for (let token = 0; token < tokens.getCount(); token++) { const to = tokens.getEndOffset(token); text.append(create('span', tokens.getClassName(token), content.slice(from, to))); from = to; }
			const number = create('span', 'rb-context-info-line', String(line)); number.style.width = `${Math.max(20, left - 16)}px`;
			element.setAttribute('role', 'status'); element.append(number, text); element.style.left = `${box.left}px`; element.style.top = `${Math.max(0, box.top - 27)}px`; element.style.maxWidth = `${box.width}px`;
			const style = font?.querySelector('.view-lines'); if (style) { const own = view.getComputedStyle(style); element.style.fontFamily = own.fontFamily; element.style.fontSize = own.fontSize; }
			host.root.append(element); hint = { element, lines, at };
		}, 'editorIsOpen');
		listen(view, 'keydown', event => { if (hint && !['Alt', 'Control', 'Shift', 'Meta'].includes(event.key) && !(event.altKey && event.code === 'KeyQ')) dropHint(); }); listen(view, 'pointerdown', dropHint); listen(view, 'wheel', dropHint);

		// ----- The direction of the text
		const painted = new Map<ICodeEditor, { clear(): void; set(list: any[]): unknown }>();
		const turn = (editor: ICodeEditor) => {
			const way = context.direction.get() ?? 'content', model = editor.getModel(); painted.get(editor)?.clear(); if (!model || way === 'content' && !model.mightContainRTL()) return;
			const decorate = (line: number, last: number, direction: TextDirection) => ({ range: { startLineNumber: line, startColumn: 1, endLineNumber: last, endColumn: model.getLineMaxColumn(last) }, options: { description: 'rocketbrain-direction', isWholeLine: true, textDirection: direction } });
			const list = way !== 'content' ? [decorate(1, model.getLineCount(), way === 'rtl' ? TextDirection.RTL : TextDirection.LTR)]
				: Array.from({ length: Math.min(20_000, model.getLineCount()) }, (_, at) => at + 1).filter(line => firstDirection(model.getLineContent(line)) === 'rtl').map(line => decorate(line, line, TextDirection.RTL));
			const own = painted.get(editor) ?? editor.createDecorationsCollection(); painted.set(editor, own); own.set(list);
		};
		const turnAll = () => { for (const editor of code.listCodeEditors()) turn(editor); };
		const meet = (editor: ICodeEditor) => {
			const model = editor.onDidChangeModel(() => turn(editor)), typed = editor.onDidChangeModelContent(event => { const resource = editor.getModel()?.uri; if (resource && !event.isFlush && editor.hasTextFocus() && texts.files.get(resource)) touch(resource); });
			editor.onDidDispose(() => { model.dispose(); typed.dispose(); painted.delete(editor); }); turn(editor);
		};
		for (const editor of code.listCodeEditors()) meet(editor); drops.push(code.onCodeEditorAdd(meet));
		const kept = host.read(directionKey); context.direction.set(directions.find(way => way === kept) ?? 'content'); if (kept && kept !== 'content') turnAll();
		for (const [way, title] of [['content', 'Content-Based'], ['ltr', 'Left-to-Right'], ['rtl', 'Right-to-Left']] as const) on(`rocketbrain.desktop.textDirection.${way}`, `${title} Text Direction`, () => { context.direction.set(way); host.write(directionKey, way); turnAll(); }, undefined, `rocketbrain.textDirection == ${way}`);

		// ----- Power Save Mode
		const save = (value: boolean) => {
			context.power.set(value); host.root.classList.toggle('rb-power-save', value);
			for (const [key, quiet] of Object.entries(powerSaving)) void settings.updateValue(key, value ? quiet : undefined, ConfigurationTarget.MEMORY);
			if (value && host.read(quietPowerKey) !== 'true') host.say('Power Save Mode is on. The editor shows no problems, hints or semantic colors until it is off.', [{ label: 'Don\'t Show Again', run: () => host.write(quietPowerKey, 'true') }, { label: 'Turn Off', run: () => save(false) }]);
		};
		on('rocketbrain.desktop.powerSave', 'Power Save Mode', () => save(!context.power.get()), undefined, 'rocketbrain.powerSave');

		// ----- The zoom of the window, and pages on the web
		drops.push(onDidChangeZoomLevel(() => host.zoomed()));
		for (const [name, title, page] of [['help', 'Help', '#readme'], ['new', 'What\'s New', '/releases'], ['issues', 'Issues', '/issues']] as const)
			on(`rocketbrain.desktop.web.${name}`, title, () => host.run('vscode.open', `https://github.com/Fenrindale/Rocketbrain${page}`));

		// ----- The process window
		let processes: HTMLElement | undefined;
		const drawProcesses = () => {
			if (!processes) return;
			const body = processes.querySelector<HTMLElement>('.rb-processes-body')!, jobs = [...backgroundJobs].filter(job => job.title || job.message);
			body.replaceChildren(...jobs.length ? jobs.map(job => {
				const row = create('div', 'rb-processes-row'), head = create('div', 'rb-processes-head'), bar = create('div', `rb-processes-bar${job.percent === undefined ? ' rb-busy' : ''}`), done = create('span', ''); head.append(create('span', 'rb-processes-name', job.title || job.message));
				if (job.cancel) { const stop = create('button', 'rb-processes-stop codicon codicon-close'); stop.title = 'Cancel'; stop.setAttribute('aria-label', `Cancel ${job.title}`); stop.addEventListener('click', () => job.cancel?.()); head.append(stop); }
				if (job.percent !== undefined) done.style.width = `${job.percent}%`; bar.append(done); row.append(head, bar, create('div', 'rb-processes-message', job.title ? job.message : '')); return row;
			}) : [(() => { const none = create('div', 'rb-processes-none'); none.append(create('span', 'codicon codicon-pass-filled'), create('span', '', 'Nothing is running in the background')); return none; })()]);
		};
		const hideProcesses = () => { processes?.remove(); processes = undefined; };
		const showProcesses = () => {
			if (!processes) {
				processes = create('div', 'rb-processes'); processes.setAttribute('role', 'dialog'); processes.setAttribute('aria-label', 'Processes');
				const title = create('div', 'rb-processes-title', 'Processes'), hide = create('button', 'rb-processes-hide codicon codicon-chrome-minimize'); hide.title = 'Hide'; hide.setAttribute('aria-label', 'Hide'); hide.addEventListener('click', hideProcesses);
				title.append(hide); processes.append(title, create('div', 'rb-processes-body')); host.root.append(processes);
				// Without its extension there is nothing to ask.
				host.run('rocketbrain.desktop.backgroundProcesses').then(takeTracked, () => undefined);
			}
			drawProcesses();
		};
		context.auto.set(host.read(autoShowKey) === 'true');
		jobsChanged = (job, began) => { drawProcesses(); if (began && context.auto.get() && !processes) setTimeout(() => { if (backgroundJobs.has(job) && (job.title || job.message)) showProcesses(); }, 500); };
		// What the extension runs without a progress of Code OSS, such as the query of a console, stands in the same list (src/desktop-background-tasks.js).
		const trackedJobs = new Map<number, BackgroundJob>();
		const takeTracked = (list: unknown) => {
			if (!Array.isArray(list)) return;
			for (const [id, job] of [...trackedJobs]) if (!list.some(item => item.id === id)) { trackedJobs.delete(id); backgroundJobs.delete(job); jobsChanged?.(job, false); }
			for (const { id, label, description } of list) if (!trackedJobs.has(id)) {
				const job: BackgroundJob = { title: label, message: description ?? '', cancel: () => void host.run('rocketbrain.desktop.backgroundProcesses', id) };
				trackedJobs.set(id, job); backgroundJobs.add(job); jobsChanged?.(job, true);
			}
		};
		drops.push(CommandsRegistry.registerCommand('rocketbrain.desktop.processes.tracked', (_accessor: ServicesAccessor, list: unknown) => takeTracked(list)), { dispose: () => takeTracked([]) });
		on('rocketbrain.desktop.processes.show', 'Show Processes', () => processes ? hideProcesses() : showProcesses());
		on('rocketbrain.desktop.processes.autoShow', 'Show Processes Automatically', () => { const value = !context.auto.get(); context.auto.set(value); host.write(autoShowKey, String(value)); }, undefined, 'rocketbrain.processes.autoShow');
		// ----- New in Database Explorer: Alt+Insert and the toolbar's New (docs/desktop-04730-explorer-new-popup.md)
		const fileNew = datagripMainMenuSpec.find(menu => menu.title === 'File')?.items.find(row => row !== '-' && row.t === 'New');
		// The popup of the toolbar and that of Quick Actions do not ask where the focus was last.
		const newRows = (inTree: boolean, toolbar: boolean) => databaseNewList(fileNew && fileNew !== '-' ? fileNew.s ?? [] : [], text => {
			const rule = ContextKeyExpr.deserialize(inTree ? text.replace(/rocketbrain\.lastPlace == databases/gu, 'true').replace(/rocketbrain\.lastPlace != databases/gu, 'false') : text);
			return !rule || contexts.contextMatchesRules(rule);
		}, toolbar);
		const newIn = async (toolbar: boolean) => {
			const { rows, commands: chosen } = newRows(toolbar, toolbar);
			const button = toolbar ? [...host.root.querySelectorAll<HTMLElement>('.pane')].find(pane => pane.querySelector('.pane-header .title')?.textContent === 'Database Explorer')
				?.querySelector<HTMLElement>('.action-label[aria-label^="New"]') : undefined, box = button?.getBoundingClientRect();
			const id = rows.length ? await host.run<string>('rocketbrain.desktop.newListPopup', { title: 'New', rows, ...box ? { at: { x: box.left, y: box.bottom } } : {} }) : undefined;
			const run = id ? chosen.get(id) : undefined;
			if (run) await host.run(run.c, ...run.a === undefined ? [] : [run.a]);
		};
		// ----- Quick Actions on a row of Database Explorer (docs/desktop-04920-explorer-row-keys.md)
		let closeQuick: (() => void) | undefined;
		on('rocketbrain.desktop.tree.databaseQuickActions', 'Show Quick Actions Popup', async () => {
			const row = treeRowPlace(host.root), kind = databaseRowKind(contexts.getContextKeyValue('rocketbrain.databaseTreeRow'), contexts.getContextKeyValue('rocketbrain.databaseTreePlace')), view = 'rocketbrain.schemaCatalog.viewOptions';
			const options = row && kind && await host.run<ExplorerOptions>(view, { operation: 'snapshot' }); if (!row || !kind || !options) return;
			const point = { x: row.left, y: row.bottom + 2 }, act = (command: string, ...args: unknown[]) => { row.back(); void host.run(command, ...args); }, set = (id: string, value: unknown) => act(view, { operation: 'set', id, value });
			const { rows, commands: chosen } = newRows(true, false), entry = (item: DatabaseNewRow): RecordedMenuEntry[] => {
				const command = chosen.get(item.id);
				return [...item.separator ? ['-' as const] : [], { title: item.label, ...item.shortcut ? { key: item.shortcut } : {}, ...item.rows ? { rows: item.rows.flatMap(entry) } : command ? { run: () => act(command.c, ...command.a === undefined ? [] : [command.a]) } : {} }];
			};
			const filter = () => { closeQuick = showKindFilter(host.root, point, options.kinds, hidden => set('hiddenKinds', hidden)); };
			closeQuick?.(); closeQuick = showRecordedMenu(host.root, point, 'Quick Actions', databaseQuickActions(kind, rows.flatMap(entry), databaseViewOptionRows(options, set, filter), /\.(?:table|view|column|key|foreignKey|index|check)\b/u.test(String(contexts.getContextKeyValue('rocketbrain.databaseTreePlace'))), act, contexts.getContextKeyValue('rocketbrain.databaseSourceConnected') === true));
		});
		on('rocketbrain.desktop.databaseNew', 'New', () => newIn(false));
		on('rocketbrain.desktop.databaseToolbarNew', 'New', () => newIn(true));
		on('rocketbrain.desktop.notifications.closeFirst', 'Close First Notification', () => host.closeFirstNotification(), 'notificationToastsVisible');

		// ----- The Presentation Assistant
		let banner: HTMLElement | undefined, fading: ReturnType<typeof setTimeout> | undefined, menuClick = 0;
		const present = (label: string, key: string | undefined) => {
			banner?.remove(); clearTimeout(fading); banner = create('div', 'rb-presentation-assistant'); banner.setAttribute('role', 'status'); banner.append(create('span', 'rb-presentation-name', label));
			if (key) banner.append(create('span', 'rb-presentation-key', `via ${key}`));
			host.root.append(banner); const own = banner; fading = setTimeout(() => { own.remove(); if (banner === own) banner = undefined; }, 4000);
		};
		// An action has the name its main menu row has, then the name Code OSS gives it.
		let rowNames: Map<string, string> | undefined;
		const title = (command: string) => {
			if (quietCommands.test(command)) return undefined;
			if (!rowNames) {
				const names = rowNames = new Map<string, string>();
				const walk = (rows: readonly MainMenuSpecRow[]) => { for (const row of rows) if (row !== '-') { if (row.c && !names.has(row.c)) names.set(row.c, row.t); if (row.s) walk(row.s); } };
				for (const menu of [...intellijMainMenuSpec, ...datagripMainMenuSpec]) walk(menu.items);
			}
			const own = MenuRegistry.getCommand(command)?.title, text = rowNames.get(command) ?? (typeof own === 'string' ? own : own?.value) ?? [...EditorExtensionsRegistry.getEditorActions()].find(action => action.id === command)?.label;
			return text?.replace(/&&/g, '').replace(/(?:…|\.\.\.)$/u, '');
		};
		const presentCommand = (command: string, key?: string) => { const label = title(command); if (label) present(label, key ?? keys.lookupKeybinding(command)?.getLabel() ?? undefined); };
		listen(view, 'keydown', event => {
			if (!context.assistant.get() || ['Alt', 'Control', 'Shift', 'Meta'].includes(event.key)) return;
			const own = new StandardKeyboardEvent(event), found = keys.softDispatch(own, own.target) as { commandId?: string | null };
			if (found.commandId) presentCommand(found.commandId, keys.resolveKeyboardEvent(own).getLabel() ?? undefined);
		});
		listen(view, 'click', event => { if ((event.target as HTMLElement | null)?.closest?.('[role="menuitem"], [role="menuitemcheckbox"]')) menuClick = Date.now(); });
		drops.push(commands.onDidExecuteCommand(({ commandId }) => { if (context.assistant.get() && Date.now() - menuClick < 400 && title(commandId)) { menuClick = 0; presentCommand(commandId); } }));
		const assist = (value: boolean) => { context.assistant.set(value); host.write(assistantKey, String(value)); if (!value) { banner?.remove(); banner = undefined; } };
		context.assistant.set(host.read(assistantKey) === 'true');
		on('rocketbrain.desktop.presentationAssistant', 'Presentation Assistant', () => { assist(!context.assistant.get()); if (context.assistant.get()) present('Presentation Assistant', undefined); }, undefined, 'rocketbrain.presentationAssistant');

		visited(); changed();
		shut = () => { dropHint(); hideProcesses(); banner?.remove(); clearTimeout(fading); jobsChanged = undefined; for (const [editor, own] of painted) if (editor.getModel()) own.clear(); };
	};
	const opened = CommandsRegistry.registerCommand('rocketbrain.desktop.menu.connect', start); drops.push(opened);
	void host.run('rocketbrain.desktop.menu.connect').catch(() => undefined);
	return {
		// The active tool window or the shown sides changed.
		changed: () => changed?.(),
		// The zoom of the window in percent.
		zoom: () => Math.round(1.2 ** getZoomLevel(host.root.ownerDocument.defaultView!) * 100),
		// The files changed in this window, the last one first.
		edited: (): URI[] => [...touched.values()].reverse(),
		// A row of a list of files gets the icon and the Git color of its file.
		dressFile(resource: URI, row: HTMLElement, label: HTMLElement) {
			const icon = row.querySelector<HTMLElement>('.rb-switcher-icon'); if (!services) return;
			if (icon) icon.className = `rb-switcher-icon monaco-icon-label ${getIconClasses(services.models, services.languages, resource).join(' ')}`;
			const own = services.decorations.getDecoration(resource, false)?.labelClassName.split(' ').filter(Boolean); if (own?.length) label.classList.add(...own);
		},
		dispose() { shut?.(); shut = changed = services = undefined; for (const drop of drops.splice(0)) drop.dispose(); },
	};
}
// END ROCKETBRAIN MENU COMMANDS
