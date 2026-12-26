import type { IDebugSession } from '../contrib/debug/common/debug.js';
import { debugDumpText } from './rocketbrainDebugText.js';
import type { DebugDumpRow, DebugLink } from './rocketbrainDebugText.js';
import { gitChoice, gitDialog, gitField, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { showTargetList } from './rocketbrainTargetList.js';

// BEGIN ROCKETBRAIN STACK TRACE
// Code | Analyze Stack Trace or Thread Dump…: a text from elsewhere, such as a mail, is shown in the Run window with links to the source
// files, a thread dump as the list of its threads (docs/desktop-04980-stack-traces-and-todo.md).

export const stackTraceType = 'rocketbrain-stack-trace';

// What stands at the beginning of a line of its own, whatever program cut the text.
const traceName = '[\\p{L}_$][\\p{L}\\p{N}_$]*', traceFailure = `(?:${traceName}\\.)+${traceName}`, traceStarts = new RegExp(['at(?=\\s|$)', 'Caused by:', 'Suppressed:', '\\.{3} ?\\d', '- (?=locked|wait|park|elim|None|<0x)', '"(?=[^"]*"(?: |:$))',
	'java\\.lang\\.Thread\\.State:', 'Locked ownable synchronizers:', 'Full thread dump', 'Found ', 'Java stack information', 'JNI global ref', 'Heap$', '={5}', 'which is held by', 'Exception in thread ', `${traceFailure}(?:Exception|Error|Throwable)(?=:|$)`].map(text => `(?:${text})`).join('|'), 'yu');
const isTraceStart = (line: string) => { traceStarts.lastIndex = 0; return traceStarts.test(line); };
const tracePlace = '\\((?:[^()\\s]+\\.\\w+(?::\\d+)?|(?:[^()\\s]+/)?(?:Native Method|Unknown Source)|<\\w+>)\\)';
// Where one line holds what were several.
const traceJoints = new RegExp(`(?<=\\S)[ \\t]+(?=at [^\\s()]+\\.[^\\s().]+${tracePlace}|(?:Caused by|Suppressed): ${traceFailure}|\\.{3} \\d+ (?:more|common)|- (?:locked|waiting|parking)[a-z ]* <0x)`, 'gu');
const traceNameOnly = new RegExp(`^(?:Caused by: |Suppressed: )?${traceFailure}\\.?$`, 'u');

/** How a line goes on in the next one: with a space, without, or not at all. `text` is where it begins, `end` its last letters. */
function traceGoesOn(text: string, end: string): ' ' | '' | undefined {
	if (/(?:^|\s)(?:at|Caused(?: by:)?|Suppressed:|\.{3}(?: ?\d+)?|Exception in thread(?: "[^"]*")?)$/u.test(end)) return ' ';
	// A frame up to the end of its place in the file, or of the archive behind it. In a message only what looks like a name counts.
	const frame = /^at\s+[^()]*(\([^()]*)?$/u.exec(text) ?? /\sat\s+[\w$]+(?:[./@-][\w$<>]*)+(\([^()]*)?$/u.exec(end);
	if (frame) return /[(/](?:Native|Unknown)$/u.test(frame[1] ?? '') ? ' ' : '';
	if (/\)\s+~?\[[^\]]*$/u.test(end)) return '';
	// The lines of a thread dump, which close what they open.
	if (/^(?:- |waiting (?:to lock|for) |java\.lang\.Thread\.State:)/u.test(text)) return /<(?:0x)?[\da-f]*$|\(object 0x[\da-f]*$|(?:\(|, )an? [^\s()]+$/u.test(text) ? '' : /\([^()]*$|State:$|^- [a-z ]+$/u.test(text) ? ' ' : undefined;
	if (/^Full thread dump [^:]*$/u.test(text)) return ' ';
	// So does the line that names a thread: behind its state the address of the stack may follow.
	return /^"(?:\\.|[^"\\])*" .*(?:=\S*|\[\d*|#\d+|\]|daemon)$/u.test(text) ? ' ' : undefined;
}

/** Puts the lines together again that a mail program or a bug tracker cut, and takes apart what it put into one line. */
export function normalizeStackTrace(source: string): string {
	let text = source.replace(/\r\n?/gu, '\n').replace(/[\u00a0\u2007\u202f]/gu, ' ').replace(/[\u200b\ufeff]/gu, '');
	// In a log or a report the ends of the lines may be written out.
	if (/\\n(?:\\t|\s)*at /u.test(text)) text = text.replace(/(?:\\r)?\\n/gu, '\n').replace(/\\t/gu, '\t');
	const raw = text.split('\n').map(line => line.replace(/^(?:\s*>)+ ?/u, '')); let longest = 0; for (const line of raw) longest = Math.max(longest, line.length);
	const goesInto = (index: number) => { const now = raw[index + 1]?.trimStart(), last = raw[index].trim(); return !!now && !!last && !isTraceStart(now); }, joint = (line: string) => traceGoesOn(line.trimStart().slice(0, 600), line.trimEnd().slice(-600)), isOpen = (line: string) => joint(line) !== undefined;
	// Cut at one width, also inside of the words: then no line that goes on is shorter.
	const cuts = raw.filter((line, index) => goesInto(index) && (line.length === longest || isOpen(line))), isCut = cuts.some(isOpen), isSharp = cuts.length > 1 && cuts.every(line => line.length === longest) && cuts.some(line => joint(line) === ''), given: string[] = [];
	for (let index = 0; index < raw.length; index++) { const line = [raw[index]]; while (isSharp && raw[index].length === longest && goesInto(index)) line.push(raw[++index]); given.push(line.join('').trimEnd()); }

	// A line grows by pieces; its beginning and its end tell how it goes on.
	const made: string[][] = []; let head = '', end = '';
	const add = (line: string) => { made.push([line]); head = line.trimStart().slice(0, 600); end = line.slice(-600); };
	const grow = (joint: string, line: string) => { made.at(-1)!.push(joint, line); if (head.length < 600) head += joint + line; end = (end + joint + line).slice(-600); };
	for (const [index, line] of given.entries()) {
		const now = line.trimStart(), before = given[index - 1] ?? '';
		if (!now) { if (head && traceGoesOn(head, end) === undefined) add(''); continue; }
		const isStart = isTraceStart(now), next = !head || isStart && !/(?:Caused by:|Suppressed:|Exception in thread "[^"]*")$/u.test(end) ? undefined : traceGoesOn(head, end);
		if (next !== undefined) { grow(next, now); continue; }
		if (head && !isStart) {
			const isFrame = /^(?:at |\.{3})/u.test(head);
			// The archive a frame comes from, and the name of an exception that was cut in two.
			if (isFrame && /\)$/u.test(end) && /^~?\[/u.test(now) || /^"(?:\\.|[^"\\])*" /u.test(head) && /^\[0x/u.test(now)) { grow(' ', now); continue; }
			if (traceNameOnly.test(head) && !/(?:Exception|Error|Throwable)$/u.test(end) && /^[\w$.]+(?::|$)/u.test(now)) { grow('', now); continue; }
			// The lines of a message stay apart unless the first word would not have fitted behind the one above it.
			if (!isSharp && !isFrame && before.length + 1 + now.split(/\s/u, 1)[0].length > longest && (isCut || before.length >= 60 && !/^\s/u.test(line) && !/[.:;{([]$/u.test(before))) { grow(' ', now); continue; }
		}
		// Empty lines between the frames came with the mail.
		if (made.length && !head && /^(?:at |\.{3} ?\d|- |Caused by:|Suppressed:)/u.test(now)) made.pop();
		add(line);
	}
	const indented = (line: string) => /^(?:at |\.{3} ?\d|- |Suppressed:)/u.test(line) ? `\t${line}` : /^java\.lang\.Thread\.State:|^Locked ownable/u.test(line) ? `   ${line}` : line;
	return made.flatMap(line => line.join('').replace(traceJoints, '\n').split('\n').map(indented)).join('\n').replace(/\n{3,}/gu, '\n\n').replace(/^\n+|\n+$/gu, '');
}

/** A text that was copied out of something else stands further in as a whole. */
export function plainStackTrace(source: string): string {
	const lines = source.replace(/\r\n?/gu, '\n').split('\n').map(line => line.trimEnd()), all = lines.filter(Boolean), [first = ''] = all;
	let shared = /^\s*/u.exec(first)![0]; for (const line of all) while (!line.startsWith(shared)) shared = shared.slice(0, -1);
	return lines.map(line => line.slice(shared.length)).join('\n').replace(/^\n+|\n+$/gu, '');
}

const traceHead = /^"(?:\\.|[^"\\])*"(?=[^\n]* (?:#\d|\w+=|daemon\b|\[\d)|[^\n]*\n\s*java\.lang\.Thread\.State:)/u;
// The threads that wait for each other: each wants a lock that the next one of the circle holds.
function traceLocked(rows: readonly DebugDumpRow[], known: ReadonlySet<string>): Set<DebugDumpRow> {
	const holders = new Map<string, DebugDumpRow>(), names = new Map(rows.map(row => [row.name, row])), found = new Set(rows.filter(row => known.has(row.name)));
	for (const row of rows) {
		// In Object.wait() a thread has given its lock back, although it is written below as locked.
		const left = new Set([...row.text.matchAll(/- waiting (?:on|to re-lock in wait\(\)) <(0x[\da-f]+)>/gu)].map(match => match[1]));
		for (const [, id] of row.text.matchAll(/- (?:locked )?<(0x[\da-f]+)>/gu)) if (!left.has(id)) holders.set(id, row);
	}
	const next = (row: DebugDumpRow) => { const name = /\bwaiting for (.+?) to release lock on </u.exec(row.text)?.[1], id = /- (?:waiting to (?:lock|re-lock in wait\(\))|parking to wait for)\s+<(0x[\da-f]+)>/u.exec(row.text)?.[1]; return name !== undefined ? names.get(name) : id !== undefined ? holders.get(id) : undefined; };
	const seen = new Set<DebugDumpRow>();
	for (const row of rows) {
		const way: DebugDumpRow[] = [];
		let at: DebugDumpRow | undefined = row; while (at && !seen.has(at)) { seen.add(at); way.push(at); at = next(at); }
		const from = at ? way.indexOf(at) : -1; if (from >= 0 && way.length - from > 1) for (const item of way.slice(from)) found.add(item);
	}
	return found;
}
/** The threads of a dump, those that wait for each other first. A text that is none has none. */
export function stackTraceThreads(text: string): DebugDumpRow[] {
	const rows: DebugDumpRow[] = [], known = new Set<string>();
	for (const part of text.split(/^(?=Full thread dump)/mu)) {
		// Below the threads the program names those that are locked, and writes their frames again.
		const [threads, ...locked] = part.split(/^Found .*deadlock.*$/mu); rows.push(...debugDumpText(threads).filter(row => traceHead.test(row.text)));
		for (const each of locked) for (const [, name] of each.split(/^Java stack information/mu)[0].matchAll(/^"((?:\\.|[^"\\])*)":$/gmu)) known.add(name);
	}
	const first = traceLocked(rows, known);
	return [...rows.filter(row => first.has(row)), ...rows.filter(row => !first.has(row))];
}

/** So many lines are typed by the browser in a tenth of a second. */
const longTrace = 300;
let traceCount = 0;
/** The Run window shows debug sessions. This one has no program behind it and only holds the text. */
export function stackTraceSession(name: string, text: string): IDebugSession {
	const id = `${stackTraceType}-${++traceCount}`, listeners = new Set<() => void>(), never = () => ({ dispose() { /* There is nothing to hear. */ } });
	let elements = text ? [{ value: `${text}\n`, severity: 3 /* the color of errors */, getId: () => `${id}-text`, toString: () => text }] : [];
	return {
		configuration: { name, type: stackTraceType, request: 'launch', noDebug: true }, unresolvedConfiguration: undefined, root: undefined, state: 0, getId: () => id, getLabel: () => name, getAllThreads: () => [], getReplElements: () => elements,
		onDidChangeReplElements: (listener: () => void) => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; }, onDidChangeName: never,
		removeReplExpressions: () => { elements = []; for (const listener of listeners) listener(); }
	} as unknown as IDebugSession;
}

export interface StackTraceActions {
	/** The text of the clipboard. */
	clipboard(): Promise<string>;
	/** Opens the tab in the Run window. With threads it shows their list in place of the text. */
	tell(session: IDebugSession, threads: DebugDumpRow[]): void;
}
export async function showStackTrace(host: GitDialogHost, actions: StackTraceActions): Promise<void> {
	const given = await actions.clipboard().catch(() => '');
	const text = await gitDialog<string>(host, { title: 'Analyze Stack Trace', width: 700, height: 520, help: true }, (body, frame) => {
		const document = host.root.ownerDocument, label = gitPart(document, 'label', 'rb-dbgd-label', 'Put a stack trace or a complete thread dump here:'), area = gitPart(document, 'textarea', 'rb-dbgd-text');
		area.id = 'rb-stack-trace-text'; label.htmlFor = area.id; area.value = given; area.wrap = 'off'; area.spellcheck = false;
		const state = () => { frame.accept.disabled = normalize.disabled = !area.value.trim(); };
		const normalize = gitPart(document, 'button', 'rb-dialog-button', 'Normalize'); normalize.type = 'button';
		// Typed in, the text can be taken back with Ctrl+Z. The browser types line by line and takes half a minute for a large dump, so a long text is
		// set at once, and Ctrl+Z goes back to the one before it here.
		let typed: { before: string; after: string } | undefined; const toTop = () => { area.setSelectionRange(0, 0); area.scrollTop = area.scrollLeft = 0; state(); };
		normalize.addEventListener('click', () => {
			const before = area.value, after = normalizeStackTrace(before); area.focus(); if (after === before) { toTop(); return; }
			if (Math.max(before.split('\n').length, after.split('\n').length) > longTrace) { typed = { before, after }; area.value = after; } else { area.select(); if (!document.execCommand('insertText', false, after)) area.value = after; } toTop();
		});
		area.addEventListener('keydown', event => {
			const isBack = event.code === 'KeyZ' && !event.shiftKey; if (!typed || event.altKey || !(event.ctrlKey || event.metaKey) || !isBack && event.code !== 'KeyY' && event.code !== 'KeyZ') return;
			const [from, to] = isBack ? [typed.after, typed.before] : [typed.before, typed.after]; if (area.value === from) { area.value = to; toTop(); }
			// What the browser knows about the time before would be put into another text.
			else if (area.value !== to) return;
			event.preventDefault();
		});
		area.addEventListener('input', state);
		// These need a plugin that knows the names of a changed program, or listen to the clipboard: there is nothing here that does it.
		const unscramble = gitChoice(document, 'checkbox', 'Unscramble stack trace', false), kinds = gitPart(document, 'select', 'rb-dialog-input'), log = gitInput(document, '', 'Log file'), detect = gitChoice(document, 'checkbox', 'Automatically detect and analyze thread dumps copied to the clipboard outside of IntelliJ IDEA', false);
		kinds.setAttribute('aria-label', 'Unscrambler'); for (const control of [unscramble.input, kinds, log, detect.input]) control.disabled = true;
		const row = gitPart(document, 'div', 'rb-gitd-field'), file = gitField(document, 'Log file:', log); row.append(unscramble.row, kinds); file.classList.add('rb-dialog-choice-disabled');
		body.append(label, area, row, file, detect.row); frame.footer.insertBefore(normalize, frame.accept); state();
		area.setSelectionRange(0, 0);
		return { focus: area, read: () => area.value };
	});
	if (text === undefined) return;
	const plain = plainStackTrace(text), threads = stackTraceThreads(plain);
	actions.tell(stackTraceSession(threads.length ? 'Thread Dump' : 'Stack Trace', plain), threads);
}

export interface TraceLinkHost {
	readonly root: HTMLElement;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	open(uri: string, line: number): Promise<unknown>;
	/** A short message. */
	tell(text: string): void;
}
interface TracePlace { uri: string; label: string; detail: string; where: string; isLibrary: boolean }
/** Opens the source of a frame. No program says which module it ran from, so several files can fit the class. */
export async function openTraceLink(host: TraceLinkHost, link: DebugLink): Promise<void> {
	// The list hangs below the link that is being pressed, by the mouse or by the buttons that go through the frames.
	const pressed = (host.root.ownerDocument.defaultView?.event?.target as Element | null | undefined)?.closest?.('.rb-dbg-link'), box = (pressed ?? host.root).getBoundingClientRect();
	const places = await host.run<TracePlace[]>('rocketbrain.java.stackTrace.places', { type: link.type, file: link.file }) ?? [], line = link.line ?? 1;
	if (!places.length) { host.tell(`No source of ${link.type} was found in the project or its libraries.`); return; }
	const row = places.length === 1 ? 0 : await showTargetList(host.root, pressed ? { left: box.left, top: box.top, bottom: box.bottom } : { left: box.left + box.width / 3, bottom: box.top + box.height / 3 }, { title: 'Choose Target File', withoutFind: true,
		rows: places.map(({ label, detail, where, isLibrary }) => ({ label, detail, where, isLibrary, icon: 'symbol-class' })) }).answer.then(answer => answer && 'row' in answer ? answer.row : undefined);
	if (row !== undefined) await host.open(places[row].uri, line);
}
// END ROCKETBRAIN STACK TRACE
