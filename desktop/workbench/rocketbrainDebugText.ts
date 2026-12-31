// BEGIN ROCKETBRAIN DEBUG TEXT
// The words of the Run and Debug tool windows as IntelliJ IDEA 2026.3 writes them: values, frames, threads, thread dumps and the
// links of the console (docs/desktop-02960-debug-window.md). Nothing here touches the page or the debugger.

export interface DebugDumpFrame { type: string; method: string; line: number; file: string; native: boolean }
export interface DebugThreadInfo { id: number; name: string; group: string; state: string; daemon: boolean; priority?: number; number?: number; frames?: DebugDumpFrame[] }
export interface DebugFrameInfo { type: string; method: string; static: boolean; returns: string; depth: number; last: boolean; canReturn: boolean; parameters: string[]; first: number; end: number;
	fields: { name: string; static: boolean; own: boolean }[] }
export interface DebugDumpRow { name: string; state: string; kind: 'run' | 'wait' | 'sleep' | 'io' | 'lock'; daemon: boolean; platform: boolean; text: string; similar: number }
export interface DebugLink { from: number; to: number; kind: 'frame' | 'file' | 'url' | 'exception' | 'difference'; type?: string; file?: string; line?: number; column?: number; library?: boolean }

const debugBoxes = /^(?:java\.lang\.)?(?:Integer|Long|Short|Byte|Double|Float|Character|Boolean)@\d+$/u;
// The engine writes `HashMap@21 size=2`, the window `{HashMap@21} size = 2`.
export function debugValue(raw: string): { type?: string; text: string; kind: 'text' | 'number' | 'plain' } {
	const value = raw.replace(/\r\n?/gu, '\n'), object = /^([\p{L}_$][^\s"@]*@\d+)(?:\s+([\s\S]*))?$/u.exec(value);
	if (object) {
		const [, type, rest = ''] = object;
		if (debugBoxes.test(type) && rest) return { type, text: rest.replace(/^"([\s\S]*)"$/u, '$1'), kind: 'number' };
		return { type, text: rest.replace(/^size=(\d+)/u, 'size = $1'), kind: /^"/u.test(rest) ? 'text' : 'plain' };
	}
	if (/^["']/u.test(value)) return { text: value, kind: 'text' };
	return { text: value, kind: /^(?:-?[\d.]|true$|false$|null$|NaN$|-?Infinity$)/u.test(value) ? 'number' : 'plain' };
}
// The elements of arrays and lists are named by their number; everything else inside a value is a field.
export const debugInside = (child: { readonly name: string; readonly value: string; readonly hasChildren?: boolean }): 'field' | 'bits' | 'object' => !/^\d+$/u.test(child.name) ? 'field' : !child.hasChildren && debugValue(child.value).type === undefined ? 'bits' : 'object';
// What stands at the end of a line of the editor.
export function debugInline(raw: string): string {
	const value = debugValue(raw), text = value.text.length > 60 ? `${value.text.slice(0, 59)}…` : value.text;
	return value.type && !text ? value.type : /^size = /u.test(text) ? ` ${text}` : text;
}

const debugSimpleType = (type: string) => type.slice(type.lastIndexOf('.') + 1), debugPackage = (type: string) => type.includes('.') ? type.slice(0, type.lastIndexOf('.')) : '';
export function debugFrameLabel(name: string, line: number, file: string, known?: Pick<DebugDumpFrame, 'type' | 'method'>): { text: string; detail: string } {
	const place = line > 0 ? line : -1;
	if (known) return { text: `${known.method}:${place}, ${debugSimpleType(known.type)} `, detail: debugPackage(known.type) ? `(${debugPackage(known.type)})` : '' };
	const java = /^(?:(.+)\.)?([^.()]+)\(.*\)$/u.exec(name);
	return java ? { text: `${java[2]}:${place}, ${java[1] ?? file}`, detail: '' } : { text: `${name}:${place}${file ? `, ${file}` : ''}`, detail: '' };
}
export function debugThreadLabel(thread: Pick<DebugThreadInfo, 'id' | 'name' | 'group' | 'state'>): string {
	return `"${thread.name}"@${thread.id.toLocaleString('en-US')}${thread.group && thread.group !== 'system' ? ` in group "${thread.group}"` : ''}: ${thread.state}`;
}

// The lines of a frame's method without comments and strings, so that only names of the code are left.
export function debugPlainCode(text: string): string {
	return text.replace(/"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//gu, found => found.replace(/[^\n]/g, ' '));
}
// The fields a method uses: its own by their name, those of a variable as `variable.field`.
export function debugUsedFields(text: string, first: number, end: number, fields: readonly string[], locals: ReadonlySet<string>): string[] {
	if (first < 1 || end < first) return [];
	const code = debugPlainCode(text).split('\n').slice(first - 1, end).join('\n'), own = new Set(fields), found = new Set<string>();
	for (const match of code.matchAll(/(?:([\p{L}_$][\p{L}\p{N}_$]*)\s*\.\s*)?([\p{L}_$][\p{L}\p{N}_$]*)(\s*\()?/gu)) {
		const [, owner, name, call] = match, before = code[match.index - 1];
		if (call || before === '.' || before !== undefined && /[\p{L}\p{N}_$@]/u.test(before)) continue;
		if (owner && owner !== 'this') { if (locals.has(owner) && name !== 'length') found.add(`${owner}.${name}`); else if (own.has(owner) && !locals.has(owner)) found.add(owner); }
		else if (own.has(name) && (owner === 'this' || !locals.has(name))) found.add(name);
	}
	return [...found];
}
// The line that declares a method, at or above its first line of code.
export function debugMethodLine(text: string, first: number, name: string): number {
	const lines = debugPlainCode(text).split('\n'), head = new RegExp(`(?:^\\s*|[\\p{L}\\p{N}_$>\\]](?<!\\b(?:return|new|throw|else|case|yield|assert))\\s+)${name.replace(/\$/gu, '\\$&')}\\s*\\([^;]*$`, 'u');
	for (let line = first; line > 0 && line > first - 12; line--) if (head.test(lines[line - 1]?.replace(/\{.*$/u, '') ?? '')) return line;
	return first;
}
// The values beside the lines of a method: a variable wherever it stands, a field only where it was used last.
export function debugInlineLines(text: string, first: number, stop: number, names: ReadonlySet<string>, locals: ReadonlySet<string> = names): { line: number; names: string[] }[] {
	const lines = debugPlainCode(text).split('\n'), result: { line: number; names: string[] }[] = [];
	for (let line = Math.max(1, first); line <= Math.min(stop, lines.length); line++) {
		const found: string[] = [];
		for (const match of lines[line - 1].matchAll(/(?<![\p{L}\p{N}_$.])(?:this\.)?([\p{L}_$][\p{L}\p{N}_$]*)(?!\s*\(|[\p{L}\p{N}_$])/gu)) if (names.has(match[1]) && !found.includes(match[1])) found.push(match[1]);
		if (found.length) result.push({ line, names: found });
	}
	const told = new Set<string>();
	for (const row of [...result].reverse()) row.names = row.names.filter(name => locals.has(name) || !told.has(name) && told.add(name));
	return result.filter(row => row.names.length);
}

// Where the class declares its fields: lines at the depth of the method, outside of every method.
export function debugFieldLines(text: string, method: number, fields: readonly string[]): { line: number; names: string[] }[] {
	const lines = debugPlainCode(text).split('\n'), depths: number[] = [], names = new Set(fields), result: { line: number; names: string[] }[] = []; let depth = 0;
	for (const line of lines) { depths.push(depth); for (const letter of line) depth += letter === '{' ? 1 : letter === '}' ? -1 : 0; }
	for (const [index, line] of lines.entries()) {
		if (depths[index] !== depths[method - 1] || /^\s*(?:return|throw)\b/u.test(line)) continue;
		const found = /^\s*(?:@?[\p{L}_$][^=;(]*[\s>\]])([\p{L}_$][\p{L}\p{N}_$]*)\s*(?:=|;|,)/u.exec(line);
		if (found && names.has(found[1])) result.push({ line: index + 1, names: [found[1]] });
	}
	return result;
}

const debugStates: Record<string, [string, string, DebugDumpRow['kind']]> = { RUNNING: ['runnable', 'RUNNABLE', 'run'], SLEEPING: ['sleeping', 'TIMED_WAITING', 'sleep'], WAIT: ['waiting', 'WAITING', 'wait'],
	MONITOR: ['waiting for monitor entry', 'BLOCKED', 'lock'], NOT_STARTED: ['not started', 'NEW', 'wait'], ZOMBIE: ['zombie', 'TERMINATED', 'wait'] };
// The threads of a paused or running program in the shape of a jstack report.
export function debugDumpRows(threads: readonly DebugThreadInfo[]): DebugDumpRow[] {
	return threads.map(thread => {
		const [state, full, kind] = debugStates[thread.state] ?? ['unknown', 'UNKNOWN', 'wait'], name = `${thread.name}@${thread.id}`;
		const head = `"${name}"${thread.daemon ? ' daemon' : ''}${thread.priority ? ` prio=${thread.priority}` : ''}${thread.number ? ` tid=0x${thread.number.toString(16)}` : ''} nid=NA ${state}`;
		const frames = (thread.frames ?? []).map(frame => `\t  at ${frame.type}.${frame.method}(${frame.native ? `${frame.file || frame.type}:-1` : frame.file ? `${frame.file}:${frame.line}` : 'Unknown Source'})`);
		return { name, state, kind, daemon: thread.daemon, platform: true, similar: 0, text: [head, `  java.lang.Thread.State: ${full}`, ...frames].join('\n') };
	});
}
// The report of jcmd or jstack, thread by thread.
export function debugDumpText(report: string): DebugDumpRow[] {
	const rows: DebugDumpRow[] = [];
	for (const block of report.replace(/\r\n?/gu, '\n').split(/\n(?=")/u).filter(part => part.startsWith('"'))) {
		const text = block.split(/\n\n(?=\S)/u)[0].replace(/\s+$/u, ''), head = text.split('\n')[0], name = /^"((?:\\.|[^"\\])*)"/u.exec(head)?.[1] ?? head;
		const full = /java\.lang\.Thread\.State: (\w+)(?: \(([^)]*)\))?/u.exec(text), said = full?.[2] ?? /\snid=\S+\s+([a-z][a-zA-Z. ]*?)\s*(?:\[0x|$)/u.exec(head)?.[1]?.trim() ?? '';
		const reads = full?.[1] === 'RUNNABLE' && /^\s+at [^\n]*(?:SocketDispatcher\.read0|FileInputStream\.read|SocketInputStream\.|Net\.(?:accept|poll)|FileDispatcherImpl\.read)/mu.test(text);
		const state = reads ? 'I/O' : full?.[1] === 'BLOCKED' ? 'waiting for monitor entry' : said || (full?.[1] ?? 'runnable').toLowerCase().replaceAll('_', ' ');
		rows.push({ name, state, kind: reads ? 'io' : state === 'sleeping' ? 'sleep' : full?.[1] === 'BLOCKED' ? 'lock' : state === 'runnable' ? 'run' : 'wait', daemon: /^"[^\n]*" [^\n]*\bdaemon\b/u.test(head), platform: true, similar: 0, text });
	}
	return rows;
}
// Threads that stand at the same place are one row.
export function debugMergeRows(rows: readonly DebugDumpRow[]): DebugDumpRow[] {
	const groups = new Map<string, DebugDumpRow[]>();
	for (const row of rows) { const key = `${row.state}\n${row.text.split('\n').slice(1).join('\n')}`; groups.set(key, [...groups.get(key) ?? [], row]); }
	return [...groups.values()].map(([row, ...others]) => ({ ...row, similar: others.length, text: [row, ...others].map(item => item.text).join('\n\n') }));
}

// What a line of the console leads to.
export function debugLinks(line: string): DebugLink[] {
	const links: DebugLink[] = [];
	if (line.length > 4000) return links;
	// The test runner writes this line under the expected and actual values of a failed comparison.
	if (line === '<Click to see difference>') return [{ from: 0, to: line.length, kind: 'difference' }];
	// Names may have the letters of any language; that of a method in Kotlin may have spaces and other signs.
	const frame = /^\s*(?:\[[^\]]*\]\s*)?at (?:[\w.-]*(?:@[\w.-]+)?\/)*([\p{ID_Continue}$.<>]+)\.[^\s.;[\]()/][^.;[\]()/]*\((?:[\w.]+(?:@[\w.+-]+)?\/)?([\p{ID_Continue}$.-]+\.(?:java|kt|kts|groovy|scala)):(\d+)\)/u.exec(line);
	if (frame) {
		const [, type, file, row] = frame, open = line.indexOf('(', frame.index), from = open + 1, to = line.indexOf(')', open);
		links.push({ from, to, kind: 'frame', type, file, line: Number(row) });
	}
	const failure = /^(?:Exception in thread "[^"]*" |Caused by: |\s*Suppressed: )?((?:[\p{L}_$][\p{L}\p{N}_$]*\.)+)([\p{Lu}][\p{L}\p{N}_$]*(?:Exception|Error|Throwable))(?=[:\s]|$)/u.exec(line);
	if (failure) { const from = line.indexOf(failure[1] + failure[2]) + failure[1].length; links.push({ from, to: from + failure[2].length, kind: 'exception', type: failure[1] + failure[2] }); }
	for (const found of line.matchAll(/\bhttps?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]}]/gu)) links.push({ from: found.index, to: found.index + found[0].length, kind: 'url', file: found[0] });
	if (!frame) for (const found of line.matchAll(/(?:file:\/\/\/?)?((?:[A-Za-z]:[\\/]|\/)(?:[^\s:*?"<>|()[\]]+[\\/])+[^\s:*?"<>|()[\]\\/]+\.\w+)(?::(\d+)(?::(\d+))?|:\[(\d+),(\d+)\]|", line (\d+))?/gu)) {
		if (links.some(link => link.from < found.index + found[0].length && link.to > found.index)) continue;
		links.push({ from: found.index, to: found.index + found[0].length, kind: 'file', file: found[1], line: Number(found[2] ?? found[4] ?? found[6]) || undefined, column: Number(found[3] ?? found[5]) || undefined });
	}
	return links.sort((a, b) => a.from - b.from);
}
/** The output filters of an external tool: regular expressions in which $FILE_PATH$, $LINE$ and $COLUMN$ stand for the parts of a link. */
export function debugFilters(filters: readonly unknown[]): RegExp[] {
	const parts: Record<string, string> = { FILE_PATH: '(?<path>(?:[A-Za-z]:)?[\\\\/][^:*?"<>|]+)', LINE: '(?<line>\\d+)', COLUMN: '(?<column>\\d+)' };
	return filters.flatMap(filter => { try { return typeof filter === 'string' && filter.includes('$FILE_PATH$') ? [new RegExp(filter.replace(/\$(FILE_PATH|LINE|COLUMN)\$/gu, (_all, name: string) => parts[name]), 'd')] : []; } catch { return []; } });
}
/** The links of a line, those of the filters first. Only the path is one. */
export function debugFilteredLinks(line: string, filters: readonly RegExp[]): DebugLink[] {
	const links: DebugLink[] = [];
	if (line.length <= 4000) for (const filter of filters) {
		const found = filter.exec(line) as RegExpExecArray & { indices?: { groups?: Record<string, [number, number] | undefined> } } | null, at = found?.indices?.groups?.path; if (!at || links.some(link => link.from < at[1] && link.to > at[0])) continue;
		links.push({ from: at[0], to: at[1], kind: 'file', file: found!.groups!.path.trim(), line: Number(found!.groups!.line) || undefined, column: Number(found!.groups!.column) || undefined });
	}
	return [...links, ...debugLinks(line).filter(link => !links.some(own => own.from < link.to && own.to > link.from))].sort((a, b) => a.from - b.from);
}
// The text of the console in its parts. The adapter marks the command line and what was typed.
export function debugConsoleParts(text: string): { kind: '' | 'command' | 'input'; text: string }[] {
	const parts: { kind: '' | 'command' | 'input'; text: string }[] = []; let kind: '' | 'command' | 'input' = '', at = 0;
	const add = (value: string) => { if (value) parts.push({ kind, text: value }); };
	for (const mark of text.matchAll(/\u001b\]7749;([a-z]*)\u0007/gu)) { add(text.slice(at, mark.index)); kind = mark[1] === 'command' || mark[1] === 'input' ? mark[1] : ''; at = mark.index + mark[0].length; }
	add(text.slice(at)); return parts;
}
const debugAnsiColors = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
// The colors a program gives its text. `state` goes on to the next piece.
export function debugAnsi(text: string, state: { classes: string[] }): { classes: string[]; text: string }[] {
	const parts: { classes: string[]; text: string }[] = []; let at = 0;
	const add = (value: string) => { if (value) parts.push({ classes: state.classes, text: value }); };
	for (const code of text.matchAll(/\u001b(?:\[([0-9;?]*)([A-Za-z])|\][^\u0007\u001b]*(?:\u0007|\u001b\\))/gu)) {
		add(text.slice(at, code.index)); at = code.index + code[0].length;
		if (code[2] !== 'm') continue;
		let classes = state.classes;
		for (const value of (code[1] || '0').split(';').map(Number)) {
			const drop = (kind: string) => { classes = classes.filter(name => !name.startsWith(kind)); };
			if (value === 0) classes = [];
			else if (value === 1 || value === 3 || value === 4) classes = [...classes, ['', 'bold', '', 'italic', 'underline'][value]];
			else if (value === 22) drop('bold'); else if (value === 23) drop('italic'); else if (value === 24) drop('underline'); else if (value === 39) drop('fg-'); else if (value === 49) drop('bg-');
			else if (value >= 30 && value < 38 || value >= 90 && value < 98) { drop('fg-'); classes = [...classes, `fg-${value >= 90 ? 'bright-' : ''}${debugAnsiColors[value % 10]}`]; }
			else if (value >= 40 && value < 48 || value >= 100 && value < 108) { drop('bg-'); classes = [...classes, `bg-${value >= 100 ? 'bright-' : ''}${debugAnsiColors[value % 10]}`]; }
		}
		state.classes = classes;
	}
	add(text.slice(at)); return parts;
}
// END ROCKETBRAIN DEBUG TEXT
