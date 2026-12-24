import { gitBrowse, gitButton, gitChoice, gitDialog, gitField, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN HTTP TOOLBAR
// The bar over a file of HTTP requests with its lists, and the windows that bring requests in or move them, where IntelliJ IDEA 2026.3
// has them (docs/desktop-03300-http-client.md). The texts and the example requests are our own.

export interface HttpBarState { file: string; environments: { own: string[]; others: { name: string; folder: string }[] }; problem?: string; chosen: string; log: boolean; lines: number[] }
export interface HttpBarHost extends GitDialogHost {
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	say(error: unknown): void;
}
const httpSelect = '?', httpNone = 'No Environment', httpBefore = '<Select Environment Before Run>';
export const httpEnvironmentLabel = (chosen: string) => chosen === httpSelect ? httpBefore : chosen || httpNone;
const httpShapes: ([string, string] | '-')[] = [['GET Request', 'get'], '-', ['POST Text Body', 'text'], ['POST Parameters Body', 'parameters'], ['POST Form with a Text Field', 'text-field'], ['POST Form with a File Field', 'file-field'], '-', ['GraphQL Query Request', 'graphql'], ['WebSocket Request', 'websocket'], '-'];
const httpCollections: ([string, string] | '-')[] = [["What's New", 'whats-new'], ['GET Requests', 'get-requests'], ['POST Requests', 'post-requests'], ['Requests with Authorization', 'requests-with-authorization'], ['Requests with Include', 'requests-with-include'], ['Requests with Loop', 'requests-with-loop'],
	['Requests with Tests and Scripts', 'requests-with-tests'], ['Response Presentations', 'response-presentations'], '-', ['GraphQL Requests', 'graphql-requests'], ['WebSocket Requests', 'websocket-requests'], '-'];
type HttpRun = (command: string, ...args: unknown[]) => () => void;

/** What can be added to a file: requests, and values of the chosen environment. */
export function httpAddRows(run: HttpRun, uri: string, state: HttpBarState | undefined): RecordedMenuEntry[] {
	const values = !!state && !!state.chosen && state.chosen !== httpSelect, value = (title: string, command: string, args: object): RecordedMenuEntry => ({ title, ...values ? { run: run(command, { uri, ...args }) } : {} });
	return [{ caption: 'New…' }, ...httpShapes.map((shape): RecordedMenuEntry => shape === '-' ? '-' : { title: shape[0], run: run('rocketbrain.http.add', { uri, shape: shape[1] }) }),
		value('Variable in Public File', 'rocketbrain.http.addVariable', { hidden: false }), value('Variable in Private File', 'rocketbrain.http.addVariable', { hidden: true }), value('Auth Configuration', 'rocketbrain.http.addAuth', {})];
}
export const httpExampleRows = (run: HttpRun): RecordedMenuEntry[] => [{ caption: 'Open HTTP Requests Collection' }, ...httpCollections.map((item): RecordedMenuEntry => item === '-' ? '-' : { title: item[0], run: run('rocketbrain.http.examples', item[1]) }), { title: 'Open HTTP Client Help' }];
export function httpEnvironmentRows(run: HttpRun, uri: string, state: HttpBarState): RecordedMenuEntry[] {
	const { own, others } = state.environments, row = (name: string): RecordedMenuEntry => ({ title: httpEnvironmentLabel(name), checked: state.chosen === name, run: run('rocketbrain.http.chooseEnvironment', { uri, name }) });
	return [row(''), '-', ...own.length ? [{ caption: 'For File' }, ...own.map(name => row(name)), '-' as const] : [], ...others.length ? [{ caption: 'From Whole Project' }, ...others.map(item => row(item.name)), '-' as const] : [],
		...own.length || others.length ? [row(httpSelect), '-' as const] : [], { title: 'Add Environment to Public File…', run: run('rocketbrain.http.addEnvironment', { uri, hidden: false }) }, { title: 'Add Environment to Private File…', run: run('rocketbrain.http.addEnvironment', { uri, hidden: true }) }];
}

export function createHttpBar(host: HttpBarHost, uri: () => string) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-http-bar'); node.setAttribute('role', 'toolbar'); node.setAttribute('aria-label', 'HTTP Request');
	// The text keeps the focus at a click, and gets it back from the menus: a button that had it would be pressed by the next blank that is typed.
	node.addEventListener('mousedown', event => event.preventDefault());
	let state: HttpBarState | undefined; const run: HttpRun = (command, ...args) => () => void host.run(command, ...args).catch(host.say);
	const below = (button: HTMLElement, label: string, rows: RecordedMenuEntry[], right = 0) => { const at = button.getBoundingClientRect(); host.menu({ x: right ? at.right - right : at.left, y: at.bottom + 2 }, label, rows); };
	const button = (icon: string, title: string, act: (button: HTMLButtonElement) => void) => { const item = gitButton(document, icon, title, act, 'rb-dbg-button'); node.append(item); return item; }, line = () => node.append(gitPart(document, 'span', 'rb-dbg-line-between'));
	const add = button('add', 'Add to HTTP Client…', made => below(made, 'New', httpAddRows(run, uri(), state))); add.setAttribute('aria-haspopup', 'menu');
	const log = button('history', 'Show HTTP Requests History', () => run('rocketbrain.http.history')()); line();
	const curl = button('copy', 'Convert to cURL and Copy', () => run('rocketbrain.http.copyCurl', { uri: uri() })());
	const bring = button('cloud-download', 'Import HTTP Request', made => below(made, 'Import HTTP Request', [{ title: 'Convert cURL to HTTP Request', run: run('rocketbrain.desktop.http.importCurl') }, { title: 'Postman Collection', run: run('rocketbrain.desktop.http.importPostman') }])); bring.setAttribute('aria-haspopup', 'menu'); line();
	const all = button('run-all', 'Run All Requests in File', () => run('rocketbrain.http.runAll', { uri: uri() })()); line();
	const label = gitPart(document, 'span', 'rb-http-bar-label', 'Run with:'), combo = gitPart(document, 'button', 'rb-http-combo'), chosen = gitPart(document, 'span', 'rb-http-combo-text', httpNone);
	combo.type = 'button'; combo.setAttribute('aria-haspopup', 'menu'); combo.append(chosen, gitPart(document, 'span', 'codicon codicon-chevron-down')); combo.addEventListener('click', () => { if (state) below(combo, 'Run with', httpEnvironmentRows(run, uri(), state)); });
	const news = gitPart(document, 'button', 'rb-http-link', "What's New"), examples = gitPart(document, 'button', 'rb-http-examples', 'Examples'); news.type = examples.type = 'button'; examples.setAttribute('aria-haspopup', 'menu'); examples.append(gitPart(document, 'span', 'codicon codicon-chevron-down'));
	news.addEventListener('click', run('rocketbrain.http.examples', 'whats-new')); examples.addEventListener('click', () => below(examples, 'Open HTTP Requests Collection', httpExampleRows(run), 230));
	node.append(label, combo, gitPart(document, 'span', 'rb-http-space'), news, examples);
	const show = (next: HttpBarState | undefined) => {
		state = next; const name = httpEnvironmentLabel(next?.chosen ?? ''); chosen.textContent = name; combo.title = next?.problem ?? `Run with: ${name}`; combo.setAttribute('aria-label', `Run with: ${name}`); combo.classList.toggle('rb-http-problem', !!next?.problem);
		log.disabled = curl.disabled = !!next?.log; all.disabled = !next?.lines.length; combo.disabled = !next;
	};
	show(undefined); return { node, show, dispose() { node.remove(); } };
}

// The window stays open with its field while the work cannot be done.
export const httpTry = (frame: { accept: HTMLButtonElement; finish(value: true): void; say(text?: string): void }, field: HTMLElement, state: () => void, work: Promise<unknown>) => {
	frame.accept.disabled = true; void work.then(() => frame.finish(true), error => { state(); frame.say(error instanceof Error ? error.message : String(error)); field.focus(); }); return undefined;
};
/** A cURL command as a request. The field starts empty: the clipboard is not read. */
export async function showHttpCurl(host: HttpBarHost): Promise<void> {
	await gitDialog<true>(host, { title: 'Convert cURL to HTTP Request', width: 640, height: 360, ok: 'Convert' }, (body, frame) => {
		const field = gitPart(body.ownerDocument, 'textarea', 'rb-dialog-input rb-http-command'); field.spellcheck = false; field.setAttribute('aria-label', 'cURL command'); field.placeholder = 'Type or paste a cURL command'; body.append(field);
		const state = () => { frame.accept.disabled = !field.value.trim(); frame.say(); }; field.addEventListener('input', state); state();
		return { focus: field, read: () => httpTry(frame, field, state, host.run('rocketbrain.http.importCurl', field.value)) };
	});
}
export async function showHttpPostman(host: HttpBarHost): Promise<void> {
	await gitDialog<true>(host, { title: 'Import from Postman Collection', width: 560, ok: 'Convert' }, (body, frame) => {
		const document = body.ownerDocument, collection = gitInput(document, '', 'Collection file'), attach = gitChoice(document, 'checkbox', 'Attach environment', false), environment = gitInput(document, '', 'Environment file');
		const state = () => { environment.disabled = !attach.input.checked; frame.accept.disabled = !collection.value.trim() || attach.input.checked && !environment.value.trim(); frame.say(); }, pick = (title: string) => (file: string) => host.run<string>('rocketbrain.desktop.pickPath', { open: file, title }).then(value => value ?? undefined);
		body.append(gitField(document, 'Collection file:', gitBrowse(document, collection, pick('Postman Collection'), state)), attach.row, gitField(document, 'Environment file:', gitBrowse(document, environment, async file => { attach.input.checked = true; return pick('Postman Environment')(file); }, state)));
		for (const input of [collection, environment]) input.addEventListener('input', state); attach.input.addEventListener('change', state); state();
		return { focus: collection, read: () => httpTry(frame, collection, state, host.run('rocketbrain.http.importPostman', { collection: collection.value.trim(), ...attach.input.checked ? { environment: environment.value.trim() } : {} })) };
	});
}
export interface HttpMoveRequest { uri: string; file: string; files: string[]; folder: string; requests: { index: number; name: string; method: string; url: string; chosen: boolean }[] }
export async function showHttpMove(host: HttpBarHost, request: HttpMoveRequest): Promise<void> {
	await gitDialog<true>(host, { title: 'Move HTTP Requests', width: 560, height: 420, ok: 'Refactor' }, (body, frame) => {
		const document = body.ownerDocument, separator = request.folder.includes('\\') ? '\\' : '/', path = gitInput(document, `${request.folder}${separator}`, 'Path'), list = gitPart(document, 'div', 'rb-http-moved');
		const files = gitButton(document, 'chevron-down', 'Request Files', () => { const at = path.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom + 2 }, 'Request Files', request.files.length ? request.files.map(file => ({ title: file, run: () => { path.value = file; state(); path.focus(); } })) : [{ title: 'No other request files' }]); });
		const box = gitBrowse(document, path, file => host.run<string>('rocketbrain.desktop.pickPath', { open: file, title: 'Request File' }).then(value => value ?? undefined), () => state()); path.after(files);
		const rows = request.requests.map(item => { const { row, input } = gitChoice(document, 'checkbox', item.name, item.chosen); row.append(gitPart(document, 'span', 'rb-gitw-detail', `${item.method} ${item.url}`)); input.addEventListener('change', () => state()); list.append(row); return { item, input }; });
		const state = () => { const named = path.value.trim(); frame.accept.disabled = !rows.some(({ input }) => input.checked) || !named || /[\\/]$/u.test(named); frame.say(); };
		list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Requests'); path.addEventListener('input', state);
		path.addEventListener('focus', () => queueMicrotask(() => path.setSelectionRange(path.value.length, path.value.length)), { once: true }); // The name is written behind the folder.
		body.append(gitField(document, 'Path:', box), gitPart(document, 'div', 'rb-gitd-label', 'Requests:'), list); state();
		return { focus: path, read: () => httpTry(frame, path, state, host.run('rocketbrain.http.moveRequests', { uri: request.uri, target: path.value.trim(), indexes: rows.filter(({ input }) => input.checked).map(({ item }) => item.index) })) };
	});
}
// END ROCKETBRAIN HTTP TOOLBAR
