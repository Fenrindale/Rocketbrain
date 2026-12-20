import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { MessageController } from '../../editor/contrib/message/browser/messageController.js';
import { ITextModelService } from '../../editor/common/services/resolverService.js';
import { URI } from '../../base/common/uri.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import type { IEditorService } from '../services/editor/common/editorService.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { showHierarchyExport } from './rocketbrainHierarchyWindow.js';
import { createHttpViewer } from './rocketbrainHttpViewer.js';
import type { HttpViewerOptions } from './rocketbrainHttpResponses.js';
import { customRegions, showConvertSchema, showFindXPath, showGenerateXml, showGenerateXsd, showRegionList } from './rocketbrainMarkupWindows.js';
import type { MarkupDialogHost, MarkupSource, XPathQuery } from './rocketbrainMarkupWindows.js';
import { createJsonPathWindow, createMessagesWindow } from './rocketbrainMessagesWindow.js';
import type { MarkupHost, MessagesTold } from './rocketbrainMessagesWindow.js';

// BEGIN ROCKETBRAIN MARKUP CONNECT
// Puts the windows of rocketbrainMessagesWindow.ts and rocketbrainMarkupWindows.ts into the workbench, with their commands. IntelliJ IDEA
// has them and DataGrip has not, so they belong to Java mode.
interface MarkupTool { show(): Promise<unknown>; hide(): void; pane(): HTMLElement | undefined }
export interface MarkupConnectHost extends Omit<MarkupHost, 'editor'> {
	mode(): 'java' | 'database';
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	readonly dialogs: Omit<GitDialogHost, 'menu' | 'pickFile' | 'pickFolder'>;
	readonly service: IEditorService;
	readonly messages: MarkupTool; readonly jsonPath: MarkupTool;
	// The folder of the project, with a separator at its end.
	folder(): string;
	// Whether the Find window has a tab.
	searched(): boolean;
	changed(): void;
}
export function connectMarkup(host: MarkupConnectHost) {
	const drops: { dispose(): void }[] = [], outer = { root: host.root, run: host.run, menu: host.menu, say: host.say, copy: host.copy, read: host.read, write: host.write, editor: () => host.service.activeEditorPane?.focus() };
	const dialogs: MarkupDialogHost = Object.assign(host.dialogs, { run: host.run, menu: host.menu, say: host.say, read: host.read, write: host.write, pickFile: () => Promise.resolve(undefined), pickFolder: (folder: string) => host.run<string>('rocketbrain.desktop.pickPath', { folder }).then(value => value ?? undefined) });
	const front = () => host.service.activeEditor?.resource, code = () => { const editor = host.service.activeTextEditorControl as ICodeEditor | undefined; return typeof editor?.getModel === 'function' && typeof editor.getPosition === 'function' ? editor : undefined; };
	let path = '';
	const messages = createMessagesWindow({ ...outer, show: () => host.messages.show(), hide: () => host.messages.hide(),
		open: (place, keep) => host.service.openEditor({ resource: URI.parse(place.uri), options: { selection: { startLineNumber: place.line, startColumn: place.column }, preserveFocus: keep, pinned: !keep } } as Parameters<IEditorService['openEditor']>[0]),
		save: async text => { const answer = await showHierarchyExport(dialogs, { path: path || `${host.folder()}messages.txt`, text, copy: host.copy, browse: file => host.run<string>('rocketbrain.java.hierarchy.browse', file) }); if (answer) { path = answer.path; await host.run('rocketbrain.java.hierarchy.save', answer); } } });
	// The editors of this window need the services of the workbench, which only a command is given.
	let finder: ReturnType<typeof createJsonPathWindow> | undefined;
	const start = (accessor: ServicesAccessor) => finder ??= ((make, texts) => createJsonPathWindow({ ...outer, show: () => host.jsonPath.show(), hide: () => host.jsonPath.hide(), viewer: (options: HttpViewerOptions) => make.invokeFunction(inner => createHttpViewer(inner, make, options)),
		file: () => { const uri = front(), language = code()?.getModel()?.getLanguageId() ?? ''; return uri?.scheme === 'file' && /^json/u.test(language) ? { uri: uri.toString(), name: uri.path.split('/').at(-1) ?? '' } : undefined; },
		text: async uri => { const found = await texts.createModelReference(URI.parse(uri)); try { return found.object.textEditorModel.getValue(); } finally { found.dispose(); } } }))(accessor.get(IInstantiationService), accessor.get(ITextModelService));
	// A command on the file in front. What cannot be done is said in a balloon.
	const about = async (then: (source: MarkupSource) => Promise<unknown>) => { const uri = front(); if (!uri || dialogs.closeDialog) return; const source = await host.run<MarkupSource>('rocketbrain.markup.about', uri.toString()); if (source) await then(source); };
	const search = async (first?: unknown) => {
		if (dialogs.closeDialog) return; const start = first && typeof (first as XPathQuery).expression === 'string' ? first as XPathQuery : undefined;
		const query = await showFindXPath(dialogs, { start, folder: host.folder(), tabs: host.searched(), modules: host.run<{ name: string }[]>('rocketbrain.project.findModules').then(list => (list ?? []).map(item => item.name)), scopes: host.run<{ id: string; label: string; off?: boolean }[]>('rocketbrain.project.findScopes').then(list => (list ?? []).filter(item => item.id !== 'previous')),
			editScopes: () => void host.run('rocketbrain.desktop.settingsDialog', { page: 'Appearance & Behavior > Scopes' }).catch(host.say) });
		if (query) await host.run('rocketbrain.markup.xpath', query);
	};
	const noCustomFoldings = 'This file has no custom folding regions.';
	const fold = async () => {
		const editor = code(), model = editor?.getModel(); if (!editor || !model) return; const regions = customRegions(model.getLinesContent());
		// Without regions IntelliJ IDEA and DataGrip 2026.3 say so in a hint above the caret; the words are Rocketbrain's.
		if (!regions.length) { const caret = editor.getPosition(); if (caret) MessageController.get(editor)?.showMessage(noCustomFoldings, caret); return; }
		const chosen = await showRegionList(host.root, 'Go to Custom Folding', regions); editor.focus(); if (chosen === undefined || editor.getModel() !== model) return;
		const { line, column } = regions[chosen]; editor.setPosition({ lineNumber: line, column }); editor.revealLineInCenterIfOutsideViewport(line);
	};
	const onFile = (command: string) => () => { const uri = front(); return uri && host.run(command, uri.toString()); };
	const commands: Record<string, (...args: unknown[]) => unknown> = { 'messages.told': event => messages.told(event as MessagesTold), 'messages.closeAll': () => messages.closeAll(), 'jsonPath.closeAll': () => finder?.closeAll(), 'markup.findByXPath': search, 'markup.customFolding': fold,
		'markup.generateDtd': onFile('rocketbrain.markup.generateDtd'), 'markup.validate': onFile('rocketbrain.markup.validate'), 'markup.generateXsd': () => about(source => showGenerateXsd(dialogs, source)), 'markup.generateXml': () => about(source => showGenerateXml(dialogs, source)), 'markup.convert': () => about(source => showConvertSchema(dialogs, source)) };
	// The windows are IntelliJ IDEA's; Custom Folding is in DataGrip's keymap too (docs/desktop-04340-custom-folding-datagrip.md).
	const everyMode = (name: string) => name.endsWith('closeAll') || name === 'markup.customFolding';
	for (const [name, run] of Object.entries(commands)) drops.push(host.command(`rocketbrain.desktop.${name}`, async (...args) => { if (host.mode() !== 'java' && !everyMode(name)) return; try { await run(...args); } catch (error) { host.say(error); } }));
	drops.push(CommandsRegistry.registerCommand('rocketbrain.desktop.markup.connect', accessor => { start(accessor); host.changed(); }), CommandsRegistry.registerCommand('rocketbrain.desktop.markup.jsonPath', accessor => start(accessor).open().catch(host.say)));
	let asked = false;
	const body = (tool: MarkupTool) => () => tool.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined;
	return {
		// Runs whenever the tool window headers are drawn.
		update(button: HTMLButtonElement, shown?: 'messages' | 'jsonPath') {
			messages.update(button, shown === 'messages', body(host.messages)); if (finder) finder.update(button, shown === 'jsonPath', body(host.jsonPath)); else if (shown === 'jsonPath' && !asked) { asked = true; void host.run('rocketbrain.desktop.markup.connect').catch(host.say); }
		},
		dispose() { for (const drop of drops.splice(0)) drop.dispose(); messages.dispose(); finder?.dispose(); },
	};
}
// END ROCKETBRAIN MARKUP CONNECT
