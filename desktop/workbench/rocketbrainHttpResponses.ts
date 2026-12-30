import { gitButton, gitPart } from './rocketbrainGitDialogs.js';
import { gitSash } from './rocketbrainGitWindow.js';
import { createTestRunner, testRunnerTime } from './rocketbrainTestRunner.js';
import type { TestRunner, TestRunnerHost, TestRunnerRun } from './rocketbrainTestRunner.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN HTTP RESPONSES
// What a run of HTTP requests shows in the Services or the Run tool window: the answer as a text with its parts marked, the request that
// was sent, the output of the scripts and the tests of the handler. The isolated IntelliJ IDEA could not send requests, so the order and
// the parts follow the pictures of its public help (docs/desktop-03300-http-client.md). The extension keeps the answers.

export interface HttpRunItem { number: number; name: string; method: string; url: string; file: string; line: number; state: string; status?: number; statusText?: string; time?: number; length?: number; stream?: boolean; socket?: boolean; tests: number; failed: number; before?: boolean; after?: boolean }
export interface HttpRunState { id: string; name: string; file: string; environment: string; live: boolean; error?: string; items: HttpRunItem[] }
type HttpHeaders = [string, string][];
export interface HttpContent extends Omit<HttpRunItem, 'tests'> {
	error?: string; problem?: string; sent?: { method: string; href: string; version?: string; headers: HttpHeaders; text?: string }; head?: { version?: string; status: number; statusText?: string; headers: HttpHeaders }; headTime?: number;
	redirects: { status: number; href: string; to: string }[]; kind?: string; own?: string; language?: string; text?: string; cut?: boolean; image?: { type: string; data: string }; saved?: { name: string; file: string }; files: string[];
	messages: { from: string; at: number; text: string }[]; closed?: { code?: number; reason?: string; stopped?: boolean }; talking?: boolean; logs: { before: HttpLog[]; after: HttpLog[] }; tests: { name: string; ok: boolean }[]; jar?: boolean;
}
interface HttpLog { text: string; level?: string }
export type HttpAction = { kind: 'sent' | 'headers' | 'preview' | 'open' | 'keepNoCookies' } | { kind: 'file'; value: number };
/** A text with looks for parts of its lines, chips behind lines, arrows beside lines, and a node in place of a body. */
export interface HttpShown {
	text: string; language: string;
	marks: { line: number; from: number; to: number; look: string; action?: HttpAction }[]; chips: { line: number; text: string; action: HttpAction }[]; folds: { line: number; open: boolean; action: HttpAction }[];
	zone?: { line: number; height: number; node: HTMLElement };
	// The body alone, and whether more of it may come: then the window follows its end.
	body?: string; follow?: boolean;
}
export interface HttpViewer { show(shown: HttpShown, same: boolean): void; wrap(on: boolean): void; scroll(to: 'start' | 'end'): void; text(): string; focus(): void; layout(): void; dispose(): void }
export interface HttpViewerOptions { box: HTMLElement; label: string; write?: boolean; act(action: HttpAction): void }

const httpDuration = (time: number) => { const all = Math.round(time), minutes = Math.floor(all / 60000), seconds = Math.floor(all % 60000 / 1000); return `${all}ms (${minutes ? `${minutes} m ` : ''}${minutes || seconds ? `${seconds} s ` : ''}${all % 1000} ms)`; };
export const httpSize = (bytes: number) => { if (bytes < 1000) return `${bytes} B`; let value = bytes, unit = -1; while (value >= 1000 && unit < 2) { value /= 1000; unit++; } return `${value.toFixed(2).replace(/\.?0+$/u, '')} ${['kB', 'MB', 'GB'][unit]}`; };
const httpLines = (text: string) => text.split(/\r\n|\r|\n/u);
const httpHeader = (headers: HttpHeaders, name: string) => headers.find(([own]) => own.toLowerCase() === name)?.[1];
// The languages of the workbench that a body of another kind is read in.
const httpOther = new Set(['javascript', 'css', 'yaml', 'markdown']);

function httpWriter() {
	const lines: string[] = [], shown: HttpShown = { text: '', language: 'plaintext', marks: [], chips: [], folds: [] };
	return {
		shown, lines,
		put(text: string, look?: string, action?: HttpAction, from = 1) { for (const line of httpLines(text)) { lines.push(line); if (look && line.length >= from) shown.marks.push({ line: lines.length, from, to: line.length + 1, look, ...action ? { action } : {} }); } return lines.length; },
		gap() { if (lines.length && lines[lines.length - 1]) lines.push(''); },
		end() { shown.text = lines.join('\n'); return shown; },
	};
}
export function httpSentLines(sent: NonNullable<HttpContent['sent']>): string[] {
	return [`${sent.method} ${sent.href}${sent.version ? ` ${sent.version}` : ''}`, ...sent.headers.map(([name, value]) => `${name}: ${value}`), ...sent.text ? ['', ...httpLines(sent.text)] : []];
}
/** The text of an answer. `open` tells which of its folded parts stand open. */
export function httpResponseText(content: HttpContent, open: { sent?: boolean; headers?: boolean } = {}, image?: { node: HTMLElement; height: number }): HttpShown {
	const write = httpWriter(), { shown, put, gap } = write, { sent, head, saved } = content, time = content.time ?? (content.stream ? content.headTime : undefined);
	put(`${sent?.method ?? content.method} ${sent?.href ?? content.url}`, 'address');
	if (sent) { shown.chips.push({ line: put(''), text: open.sent ? 'Hide Request' : 'Show Request', action: { kind: 'sent' } }); if (open.sent) put(httpSentLines(sent).slice(1).join('\n'), 'sent'); }
	write.lines.push('');
	const code = (length: boolean) => head && put(`Response code: ${head.status}${head.statusText ? ` (${head.statusText})` : ''}${time === undefined ? '' : `; Time: ${httpDuration(time)}`}${length && content.length !== undefined ? `; Content length: ${content.length} bytes (${httpSize(content.length)})` : ''}`, 'note');
	if (head) {
		for (const step of content.redirects) put(`${step.status} -> ${step.to}`, 'note');
		put(`${head.version ?? 'HTTP/1.1'} ${head.status}${head.statusText ? ` ${head.statusText}` : ''}`, 'status');
		if (head.headers.length) {
			const type = httpHeader(head.headers, 'content-type'), line = put(open.headers ? head.headers.map(([name, value]) => `${name}: ${value}`).join('\n') : `(Headers) …${type ? `Content-Type: ${type}…` : ''}`, 'headers', { kind: 'headers' });
			shown.folds.push({ line: open.headers ? line - head.headers.length + 1 : line, open: !!open.headers, action: { kind: 'headers' } });
		}
		write.lines.push('');
		if (content.stream) { code(false); write.lines.push(''); }
	}
	if (content.messages.length) { for (const message of content.messages) { const [first = '', ...rest] = httpLines(message.text), line = put(`${message.from === 'client' ? '→' : '←'} ${first}`); shown.marks.push({ line, from: 1, to: 2, look: message.from === 'client' ? 'mine' : 'theirs' }); if (rest.length) put(rest.join('\n')); } shown.follow = true; gap(); }
	else if (image) { shown.zone = { ...image, line: write.lines.length }; gap(); }
	else if (content.text) {
		shown.language = content.kind === 'json' || content.kind === 'xml' || content.kind === 'html' ? `rocketbrain-answer-${content.kind}` : content.language && httpOther.has(content.language) ? content.language : 'plaintext';
		put(content.text); shown.body = write.lines.join('\n'); shown.follow = content.stream;
		if (content.state !== 'running') gap();
		if (content.cut) { put('This is the beginning of the answer. Its file holds all of it.', 'note'); gap(); }
	}
	if (content.kind === 'binary') { put('The answer is no text.', 'note'); gap(); }
	if (content.closed && !content.closed.stopped) { put(`The connection was closed${content.closed.code ? `: ${content.closed.code}${content.closed.reason ? ` ${content.closed.reason}` : ''}` : ''}`, 'note'); gap(); }
	if (content.state === 'stopped') { put('The request was stopped.', 'note'); gap(); }
	if (content.error) { put(content.error, 'error'); gap(); }
	if (content.problem) { put(content.problem, 'error'); gap(); }
	const file = (name: string, action: HttpAction) => { put('Response file saved.', 'note'); return put(`> ${name}`, 'link', action, 3); };
	if (saved) { const line = file(saved.name, { kind: 'open' }); if (content.own === 'html') shown.chips.push({ line, text: 'Show Preview', action: { kind: 'preview' } }); }
	content.files.forEach((name, value) => file(name, { kind: 'file', value }));
	if (saved || content.files.length) gap();
	if (head && !content.stream && content.state !== 'running') { code(!content.socket); gap(); }
	if (content.jar && content.state !== 'running') shown.chips.push({ line: put('Cookies are preserved between requests:', 'note'), text: 'Disable', action: { kind: 'keepNoCookies' } });
	while (write.lines.length > 1 && !write.lines[write.lines.length - 1] && !shown.chips.some(chip => chip.line === write.lines.length) && shown.zone?.line !== write.lines.length) write.lines.pop();
	return write.end();
}
export function httpLogText(logs: readonly HttpLog[], none: string): HttpShown { const { put, end } = httpWriter(); for (const entry of logs) put(entry.text, entry.level === 'error' ? 'error' : undefined); if (!logs.length) put(none, 'note'); return end(); }
export const httpStatus = (item: HttpRunItem) => item.state === 'error' ? 'Failed' : item.status === undefined ? '' : `Status: ${item.status}${item.time === undefined ? '' : ` (${testRunnerTime(item.time)})`}`;
const httpFailed = (item: HttpRunItem) => item.state === 'error' || item.failed > 0;
const httpIcon = (item: HttpRunItem) => item.state === 'running' ? 'loading' : item.state === 'waiting' ? 'circle-large-outline' : item.state === 'stopped' ? 'debug-stop' : httpFailed(item) ? 'error' : 'pass';

// The size and the colors of a picture, read from its first bytes; the browser tells the size of the others.
export function httpImageDepth(type: string, bytes: string): number | undefined {
	const at = (index: number) => bytes.charCodeAt(index);
	if (type === 'image/png') { const parts = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[at(25)]; return parts && at(24) * parts; }
	if (type === 'image/gif') return (at(10) & 7) + 1;
	if (type === 'image/bmp') return at(28) | at(29) << 8;
	if (type === 'image/jpeg' || type === 'image/jpg') return 24;
	return type === 'image/webp' ? 32 : undefined;
}
// A small viewer for pictures with the buttons of the image editor.
export function createHttpImage(document: Document, image: { type: string; data: string }, length: number, sized: () => void) {
	const node = gitPart(document, 'div', 'rb-http-image'), bar = gitPart(document, 'div', 'rb-http-image-bar'), box = gitPart(document, 'div', 'rb-http-image-box'), sheet = gitPart(document, 'div', 'rb-http-image-sheet'), picture = gitPart(document, 'img', ''), about = gitPart(document, 'span', 'rb-http-image-about');
	let zoom = 1, height = 60; const sizes = () => { picture.style.width = `${Math.max(1, Math.round(picture.naturalWidth * zoom))}px`; sheet.classList.toggle('rb-http-big', zoom >= 4); };
	const button = (icon: string, title: string, run: () => void) => { const item = gitButton(document, icon, title, run, 'rb-dbg-button'); bar.append(item); return item; }, line = () => bar.append(gitPart(document, 'span', 'rb-dbg-line-between'));
	const pressed = (icon: string, title: string, name: string) => { const item = button(icon, title, () => item.setAttribute('aria-pressed', String(sheet.classList.toggle(name)))); item.setAttribute('aria-pressed', 'false'); };
	pressed('symbol-color', 'Show Chessboard', 'rb-http-chess'); pressed('table', 'Show Grid', 'rb-http-grid'); line();
	button('zoom-in', 'Zoom In', () => { zoom = Math.min(32, zoom * 2); sizes(); }); button('zoom-out', 'Zoom Out', () => { zoom = Math.max(1 / 32, zoom / 2); sizes(); });
	const actual = button('symbol-ruler', 'Actual Size', () => { zoom = 1; sizes(); }); actual.className = 'rb-dbg-button rb-http-actual'; actual.textContent = '1:1';
	button('screen-full', 'Fit Zoom to Window', () => { zoom = Math.min((box.clientWidth - 16) / (picture.naturalWidth || 1), (box.clientHeight - 16) / (picture.naturalHeight || 1)); sizes(); }); button('eye', 'Show Color Picker', () => undefined).disabled = true;
	const name = image.type.replace(/^image\//u, '').replace(/^(?:x-|vnd\.microsoft\.)/u, '').replace(/\+.*$/u, '').toUpperCase(); let depth: number | undefined; try { depth = httpImageDepth(image.type, atob(image.data.slice(0, 400))); } catch { /* No picture. */ }
	about.textContent = `${name} ${httpSize(length)}`; picture.alt = `${name} picture`; picture.draggable = false;
	picture.addEventListener('load', () => { about.textContent = `${picture.naturalWidth}x${picture.naturalHeight} ${name}${depth ? ` (${depth}-bit color)` : ''} ${httpSize(length)}`; height = Math.min(360, Math.max(60, picture.naturalHeight + 52)); sizes(); sized(); });
	picture.addEventListener('error', () => { about.textContent = `The picture cannot be shown: ${name} ${httpSize(length)}`; });
	bar.append(about); sheet.append(picture); box.append(sheet); node.append(bar, box); picture.src = `data:${image.type};base64,${image.data}`;
	return { node, get height() { return height; } };
}

export interface HttpRunHost extends Omit<TestRunnerHost, 'state' | 'act'> {
	state(id: string): Promise<HttpRunState | undefined>; content(id: string, number: number, format?: string): Promise<HttpContent>; tests(id: string, number: number): Promise<TestRunnerRun>;
	act(id: string, number: number, action: string, value?: unknown): Promise<unknown>; rerun(): void;
	viewer(options: HttpViewerOptions): HttpViewer;
}
type HttpPage = 'console' | 'request' | 'before' | 'after' | 'tests';
const httpPages: Record<HttpPage, string> = { console: 'Console', request: 'Request', before: 'Pre-request Handler', after: 'Response Handler', tests: 'Tests' };
const httpFormats = [['text', 'Text', 'plaintext'], ['json', 'JSON', 'json'], ['xml', 'XML', 'xml'], ['html', 'HTML', 'html']] as const;
const httpListKey = 'rocketbrain.http.list.v1';

export function createHttpResponses(host: HttpRunHost, runId: string, live: () => boolean) {
	const { document } = host, window = document.defaultView!, node = gitPart(document, 'div', 'rb-http-run'), list = gitPart(document, 'div', 'rb-http-list'), main = gitPart(document, 'div', 'rb-http-main'), tabs = gitPart(document, 'div', 'rb-http-tabs'), page = gitPart(document, 'div', 'rb-http-page');
	const text = gitPart(document, 'div', 'rb-http-text'), strip = gitPart(document, 'div', 'rb-dbg-strip rb-http-strip'), checks = gitPart(document, 'div', 'rb-http-tests'), talk = gitPart(document, 'div', 'rb-http-talk');
	list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Requests'); list.tabIndex = 0; tabs.setAttribute('role', 'tablist'); list.style.width = `${Math.min(600, Math.max(120, Number(host.read(httpListKey)) || 240))}px`;
	let state: HttpRunState | undefined, chosen = 0, held = false, current: HttpContent | undefined, shownPage: HttpPage = 'console', last = '', asking = false, again = false, disposed = false, wrapped = host.softWrap(), view: HttpViewer | undefined, field: HttpViewer | undefined, format = 'text';
	const open = new Map<number, { sent?: boolean; headers?: boolean }>(), formats = new Map<number, string>(), runners = new Map<number, TestRunner>(), images = new Map<number, ReturnType<typeof createHttpImage>>();
	const fail = (task: Promise<unknown> | void) => { void Promise.resolve(task).catch(error => host.say(error)); }, act = (action: string, value?: unknown) => fail(host.act(runId, chosen, action, value));
	const sash = gitSash(document, true, () => list.offsetWidth, size => { list.style.width = `${Math.max(120, size)}px`; }, () => host.write(httpListKey, String(list.offsetWidth)));

	const pressed = (action: HttpAction) => {
		if (action.kind === 'sent' || action.kind === 'headers') { const own = open.get(chosen) ?? {}; own[action.kind] = !own[action.kind]; open.set(chosen, own); draw(); }
		else if (action.kind === 'file') act('open', action.value); else act(action.kind);
	};
	const viewer = () => { if (!view) { view = host.viewer({ box: text, label: 'Response', act: pressed }); view.wrap(wrapped); } return view; };
	const pages = (): HttpPage[] => {
		if (!current) return ['console']; const { before, after } = current;
		return before || after || current.tests.length ? ['console', 'request', ...before ? ['before' as const] : [], ...after ? ['after' as const] : [], ...after || current.tests.length ? ['tests' as const] : []] : ['console'];
	};
	const runner = (number: number) => {
		let item = runners.get(number);
		if (!item) runners.set(number, item = createTestRunner({ ...host, state: async () => ({ run: await host.tests(runId, number), history: [] }), changed: () => undefined, repeats: false,
			act: async (_, action, id) => { if (action === 'jump' && id?.startsWith('test:')) return host.act(runId, number, 'test', Number(id.slice(5))); if (action === 'run' || action === 'rerunFailed') host.rerun(); return undefined; } }, `${runId}:${number}`, live));
		return item;
	};
	const choose = (number: number, byHand = true) => { if (byHand) held = true; if (number === chosen) return; chosen = number; current = undefined; draw(); refresh(); };

	const drawList = () => {
		const items = state?.items ?? []; list.hidden = sash.hidden = items.length < 2;
		list.replaceChildren(...items.map(item => {
			const row = gitPart(document, 'div', `rb-http-row rb-http-${item.state}${httpFailed(item) ? ' rb-http-bad' : ''}`); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(item.number === chosen)); row.title = `${item.method} ${item.url}`;
			row.append(gitPart(document, 'span', `codicon codicon-${httpIcon(item)}${item.state === 'running' ? ' codicon-modifier-spin' : ''}`), gitPart(document, 'span', 'rb-http-name', item.name), gitPart(document, 'span', 'rb-http-status', httpStatus(item)));
			row.addEventListener('mousedown', event => { if (event.button === 0 && item.number > 0) choose(item.number); }); row.addEventListener('dblclick', () => { if (item.number > 0) act('source'); }); return row;
		}));
	};
	const drawTabs = () => {
		const all = pages(); if (!all.includes(shownPage)) shownPage = 'console'; tabs.hidden = all.length < 2;
		tabs.replaceChildren(...all.map(name => {
			const tab = gitPart(document, 'div', `rb-dbg-tab${name === shownPage ? ' rb-selected' : ''}`, httpPages[name]); tab.setAttribute('role', 'tab'); tab.tabIndex = 0; tab.setAttribute('aria-selected', String(name === shownPage));
			const show = () => { shownPage = name; draw(); }; tab.addEventListener('mousedown', event => { if (event.button === 0) { event.preventDefault(); show(); } }); tab.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); show(); } }); return tab;
		}));
	};
	const picture = () => {
		if (!current?.image) return undefined; let item = images.get(chosen);
		if (!item) images.set(chosen, item = createHttpImage(document, current.image, current.length ?? 0, () => draw())); return item;
	};
	const shownText = (): HttpShown | undefined => {
		if (!current) return state?.error ? httpLogText([{ text: state.error, level: 'error' }], '') : undefined;
		if (shownPage === 'request') return current.sent ? { ...httpLogText([{ text: httpSentLines(current.sent).join('\n') }], ''), language: 'rocketbrain-http' } : httpLogText([], 'The request was not sent.');
		if (shownPage === 'before' || shownPage === 'after') return httpLogText(current.logs[shownPage], 'The script wrote nothing.');
		const image = picture(); return httpResponseText(current, open.get(chosen), image && { node: image.node, height: image.height });
	};
	const draw = () => {
		if (disposed) return; drawList(); drawTabs(); const tests = shownPage === 'tests' ? runner(chosen) : undefined;
		text.hidden = strip.hidden = !!tests; checks.hidden = !tests;
		if (tests) { if (checks.lastElementChild !== tests.node) { const bar = gitPart(document, 'div', 'rb-http-tests-bar'), more = gitButton(document, 'kebab-vertical', 'More', () => { const at = more.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom + 2 }, 'More', tests.moreRows({ title: 'Modify Run Configuration…', run: () => host.modify() })); }, 'rb-dbg-button'); bar.append(...tests.after.slice(1), more); checks.replaceChildren(bar, tests.node); tests.shown(); } tests.tools(); }
		else { const shown = shownText(), now = `${chosen}:${shownPage}`; if (shown) viewer().show(shown, now === last); last = now; }
		const body = shownPage === 'console' && current?.text !== undefined, kind = current?.kind;
		eye.disabled = !body || !current?.own; copy.disabled = !body; into.disabled = !current?.saved; eye.title = `View Settings${kind && eye.disabled === false ? `: ${httpFormats.find(([id]) => id === kind)?.[1] ?? 'Text'}` : ''}`; wrap.setAttribute('aria-pressed', String(wrapped));
		talk.hidden = !current?.socket || shownPage !== 'console' || !live() && !current.talking; send.disabled = close.disabled = !current?.talking;
		if (!talk.hidden && !field) { field = host.viewer({ box: writing, label: 'Message to be sent to WebSocket', write: true, act: () => undefined }); field.show({ text: '', language: 'plaintext', marks: [], chips: [], folds: [] }, false); }
	};

	const tool = (icon: string, title: string, run: () => void) => { const button = gitButton(document, icon, title, run, 'rb-dbg-button'); strip.append(button); return button; };
	const eye = tool('eye', 'View Settings', () => { const at = eye.getBoundingClientRect(), rows: RecordedMenuEntry[] = httpFormats.map(([id, title]) => ({ title, checked: current?.kind === id, run: () => { formats.set(chosen, id); refresh(); } })); host.menu({ x: at.left - 120, y: at.bottom + 2 }, 'View Settings', rows); });
	const wrap = tool('word-wrap', 'Use Soft Wraps', () => { wrapped = host.softWrap(!wrapped); view?.wrap(wrapped); draw(); });
	tool('arrow-up', 'Scroll to the Top', () => view?.scroll('start')); tool('arrow-down', 'Scroll to the End', () => view?.scroll('end'));
	const copy = tool('copy', 'Copy Response Body', () => { if (current?.text !== undefined) host.copy(current.text); }), into = tool('go-to-file', 'Open Response File in Editor', () => act('open'));

	// A connection takes further messages from a field under its text.
	const head = gitPart(document, 'div', 'rb-http-talk-head'), writing = gitPart(document, 'div', 'rb-http-talk-text'), kinds = gitPart(document, 'button', 'rb-http-talk-kind', 'Plain Text'), send = gitButton(document, 'send', 'Send Message', () => fail(sending()), 'rb-dbg-button'), close = gitButton(document, 'debug-disconnect', 'Close Connection', () => act('close'), 'rb-dbg-button');
	kinds.type = 'button'; kinds.setAttribute('aria-haspopup', 'menu'); send.title = 'Send Message Ctrl+Enter';
	kinds.addEventListener('click', () => { const at = kinds.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom + 2 }, 'Format', httpFormats.map(([id, title, language]) => ({ title: id === 'text' ? 'Plain Text' : title, checked: format === id, run: () => { format = id; kinds.textContent = id === 'text' ? 'Plain Text' : title; field?.show({ text: field.text(), language, marks: [], chips: [], folds: [] }, true); } }))); });
	const sending = async () => { const message = field?.text() ?? ''; if (!message || !current?.talking) return; await host.act(runId, chosen, 'send', message); field!.show({ text: '', language: httpFormats.find(([id]) => id === format)![2], marks: [], chips: [], folds: [] }, false); field!.focus(); };
	writing.addEventListener('keydown', event => { if (event.key === 'Enter' && event.ctrlKey && !event.altKey && !event.shiftKey) { event.preventDefault(); event.stopPropagation(); fail(sending()); } }, true);
	head.append(gitPart(document, 'span', '', 'Message to be sent to WebSocket'), kinds, gitPart(document, 'span', 'rb-http-space'), send, close); talk.append(head, writing); talk.hidden = true;

	list.addEventListener('keydown', event => {
		const items = (state?.items ?? []).filter(item => item.number > 0), at = items.findIndex(item => item.number === chosen), to = event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? at - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : undefined;
		if (event.key === 'F4') { event.preventDefault(); event.stopPropagation(); if (chosen > 0) act('source'); } else if (to !== undefined) { event.preventDefault(); event.stopPropagation(); if (items[to]) { choose(items[to].number); list.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); } }
	});

	// The extension tells that the run changed; only the request on show is read whole.
	async function read() {
		state = await host.state(runId); const items = (state?.items ?? []).filter(item => item.number > 0);
		if (!held || !items.some(item => item.number === chosen)) { const next = (items.find(item => item.state === 'running') ?? items.at(-1))?.number ?? 0; if (next !== chosen) { chosen = next; current = undefined; } }
		const number = chosen; if (number) { const found = await host.content(runId, number, formats.get(number)); if (number === chosen) current = found; runners.get(number)?.refresh(); }
	}
	function refresh() {
		if (disposed) return; if (asking) { again = true; return; } asking = true;
		void read().catch(error => { if (!disposed) host.say(error); }).then(() => { asking = false; if (disposed) return; draw(); host.changed?.(); if (again) { again = false; refresh(); } });
	}
	page.append(text, strip, checks); main.append(tabs, page, talk); node.append(list, sash, main); window.setTimeout(refresh, 0); draw();
	return {
		node, before: [] as HTMLButtonElement[], after: [] as HTMLButtonElement[], icon: 'globe', moreRows: (modify: RecordedMenuEntry): RecordedMenuEntry[] => [modify], refresh, tools() { draw(); },
		get result() { return !state || state.live ? undefined : state.error || state.items.some(httpFailed) ? 'error' : 'pass'; },
		// The gray text behind the name in Services.
		get detail() { const items = state?.items ?? []; return items.length === 1 ? httpStatus(items[0]) : ''; },
		focus() { if (shownPage === 'tests') runners.get(chosen)?.focus(); else view?.focus(); },
		shown() { view?.layout(); field?.layout(); if (shownPage === 'tests') runners.get(chosen)?.shown(); },
		dispose() { disposed = true; view?.dispose(); field?.dispose(); for (const item of runners.values()) item.dispose(); node.remove(); },
	};
}
export type HttpResponses = ReturnType<typeof createHttpResponses>;
// END ROCKETBRAIN HTTP RESPONSES
