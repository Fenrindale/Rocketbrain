import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import type { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import type { IEditorService } from '../services/editor/common/editorService.js';
import { createHttpBar, httpAddRows, httpExampleRows, showHttpCurl, showHttpMove, showHttpPostman } from './rocketbrainHttpToolbar.js';
import type { HttpBarHost, HttpBarState, HttpMoveRequest } from './rocketbrainHttpToolbar.js';

// BEGIN ROCKETBRAIN HTTP CONNECT
// Hangs the bar of rocketbrainHttpToolbar.ts over every editor with requests and puts the run arrows beside their lines. IntelliJ IDEA has
// the HTTP Client and DataGrip has not, so both are there in Java mode only.
// The row under the tabs shows for the first name (desktop/editor-breadcrumbs.cjs), 34 px high with the second.
const httpRow = ['rb-sql-console-host', 'rb-http-host'], httpLanguage = 'rocketbrain-http', httpArrow = 'codicon-rocketbrain-java-main rb-http-run-arrow', httpGutterKeys = ['rocketbrain.editor.gutterIcons', 'rocketbrain.editor.gutterRunLineMarker'];
interface HttpEditor { editor: ICodeEditor; marks?: ReturnType<ICodeEditor['createDecorationsCollection']>; bar?: ReturnType<typeof createHttpBar>; row?: HTMLElement; state?: HttpBarState; due: number; turn: number; drop: { dispose(): void }[] }

type HttpHost = HttpBarHost & { mode(): 'java' | 'database'; editors(): ICodeEditor[]; service: IEditorService; configuration: IConfigurationService };
export function connectHttp(outer: Omit<HttpHost, 'pickFile' | 'pickFolder'>) {
	const host: HttpHost = Object.assign(outer, { pickFile: () => Promise.resolve(undefined), pickFolder: () => Promise.resolve(undefined) });
	const held = new Map<ICodeEditor, HttpEditor>(), drops: { dispose(): void }[] = [], window = host.root.ownerDocument.defaultView!; const setting = (key: string) => host.configuration.getValue?.(key);
	const run = (command: string, ...args: unknown[]) => () => void host.run(command, ...args).catch(host.say), uriOf = (item: HttpEditor) => item.editor.getModel()?.uri.toString() ?? '';
	const requests = (item: HttpEditor) => { const model = item.editor.getModel(); return host.mode() === 'java' && model?.getLanguageId() === httpLanguage && model.uri.scheme === 'file'; };
	const unhang = (item: HttpEditor) => { item.bar?.dispose(); item.row?.classList.remove(...httpRow); item.bar = item.row = undefined; item.state = undefined; item.marks?.clear(); };
	const draw = (item: HttpEditor) => {
		const { editor, state } = item, model = editor.getModel(); item.bar?.show(state); if (!model) return; const lines = httpGutterKeys.every(key => setting(key) !== false) ? state?.lines ?? [] : [];
		if (lines.length) item.marks ??= editor.createDecorationsCollection();
		item.marks?.set(lines.filter(line => line < model.getLineCount()).map(line => ({ range: { startLineNumber: line + 1, startColumn: 1, endLineNumber: line + 1, endColumn: 1 }, options: { description: 'rocketbrain-http-run', glyphMarginClassName: httpArrow, glyphMargin: { position: 1 }, glyphMarginHoverMessage: { value: 'Run HTTP Request Ctrl+Shift+F10' }, zIndex: 1 } })));
	};
	const ask = (item: HttpEditor, wait = 0) => {
		window.clearTimeout(item.due); item.due = window.setTimeout(() => {
			if (!requests(item)) return; const turn = ++item.turn, uri = uriOf(item);
			// Before the extension has started nobody answers; it tells when it has (rocketbrain.desktop.http.changed).
			void host.run<HttpBarState>('rocketbrain.http.editorState', uri).then(state => { if (turn === item.turn && uri === uriOf(item)) { item.state = state; draw(item); } }, () => undefined);
		}, wait);
	};
	const place = (item: HttpEditor) => {
		if (!requests(item)) { if (item.bar) unhang(item); return; }
		const row = item.editor.getDomNode()?.closest<HTMLElement>('.editor-group-container')?.querySelector<HTMLElement>('.breadcrumbs-below-tabs') ?? undefined;
		if (row !== item.row || !item.bar?.node.isConnected) { const { state } = item; unhang(item); if (row) { item.row = row; item.bar = createHttpBar(host, () => uriOf(item)); row.prepend(item.bar.node); row.classList.add(...httpRow); item.state = state; } }
		draw(item); ask(item);
	};
	const watch = (editor: ICodeEditor): HttpEditor => {
		const item: HttpEditor = { editor, due: 0, turn: 0, drop: [] }, again = () => { item.state = undefined; place(item); };
		item.drop.push(editor.onDidChangeModel(again), editor.onDidChangeModelLanguage(again), editor.onDidChangeModelContent(() => { if (item.bar) ask(item, 250); }), editor.onDidDispose(() => { window.clearTimeout(item.due); unhang(item); held.delete(editor); }),
			editor.onMouseDown(event => { const line = event.target.position?.lineNumber; if (event.target.type !== 2 || !event.event.leftButton || !line || !event.target.element?.classList.contains('rb-http-run-arrow') || !item.marks?.getRanges().some(range => range.startLineNumber === line)) return; event.event.preventDefault(); run('rocketbrain.http.run', { uri: uriOf(item), line: line - 1 })(); }));
		return item;
	};
	const refresh = () => {
		const seen = new Set(host.editors()); for (const editor of seen) { let item = held.get(editor); if (!item) held.set(editor, item = watch(editor)); place(item); }
		// An editor out of sight gives its row back.
		for (const [editor, item] of held) if (!seen.has(editor) && item.bar) unhang(item);
	};
	const active = () => [...held.values()].find(item => item.editor === host.service.activeTextEditorControl && item.bar), told = () => { for (const item of held.values()) if (item.bar) ask(item); };
	const middle = (width: number) => { const box = (host.root.querySelector('.part.editor') ?? host.root).getBoundingClientRect(); return { x: Math.round(box.left + (box.width - width) / 2), y: Math.round(box.top + 80) }; };
	const commands: [string, (...args: never[]) => unknown][] = [['changed', () => told()], ['importCurl', () => showHttpCurl(host)], ['importPostman', () => showHttpPostman(host)], ['move', (request: HttpMoveRequest) => showHttpMove(host, request)],
		// The same lists from the main menu stand over the editor.
		['examples', () => host.menu(middle(230), 'Open HTTP Requests Collection', httpExampleRows(run))], ['add', () => { const item = active(); host.menu(middle(210), 'New', httpAddRows(run, item ? uriOf(item) : '', item?.state)); }]];
	for (const drop of [host.service.onDidVisibleEditorsChange?.(refresh), host.service.onDidActiveEditorChange?.(refresh), host.configuration.onDidChangeConfiguration?.(event => { if (httpGutterKeys.some(key => event.affectsConfiguration(key))) for (const item of held.values()) draw(item); })]) if (drop) drops.push(drop);
	for (const [name, action] of commands) drops.push(CommandsRegistry.registerCommand(`rocketbrain.desktop.http.${name}`, (_: ServicesAccessor, ...args: unknown[]) => action(...args as never[])));
	refresh();
	return { refresh, dispose() { for (const item of held.values()) { window.clearTimeout(item.due); unhang(item); for (const drop of item.drop) drop.dispose(); } held.clear(); for (const drop of drops.splice(0)) drop.dispose(); } };
}
// END ROCKETBRAIN HTTP CONNECT
