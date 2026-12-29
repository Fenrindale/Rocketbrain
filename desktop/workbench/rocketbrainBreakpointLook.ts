import { javaTokens } from './rocketbrainSmartKeysJava.js';
import type { JavaToken } from './rocketbrainSmartKeysJava.js';
import type { IDebugService } from '../contrib/debug/common/debug.js';

// BEGIN ROCKETBRAIN BREAKPOINT LOOK
// What a breakpoint does when it is hit, in the form the debugger is told it, and the mark that shows its kind and its state: beside the
// text, over the numbers of the lines, and in the Breakpoints window. Nothing here knows an editor or a dialog.

/** Whom a hit stops, what it logs, and whether the breakpoint goes with its first hit. */
export interface BreakpointAction { suspend: 'all' | 'thread' | 'none'; hit: boolean; stack: boolean; log: string; once: boolean }
export interface BreakpointTold { mode?: string; logMessage?: string }
const breakpointModeStart = 'rocketbrain:';

// What "Breakpoint hit" message and "Evaluate and log" write is one log message for a debugger that knows no more, with expressions in braces.
export function debugLogMessage(where: string, hit: boolean, expression: string): string | undefined { return [...hit ? [`Breakpoint reached at ${where}`] : [], ...expression ? [`{${expression}}`] : []].join(' ') || undefined; }
export function debugLogParts(message: string | undefined): { hit: boolean; expression: string } {
	const text = message ?? '', hit = /^Breakpoint reached at \S+ ?/u.exec(text), rest = text.slice(hit?.[0].length ?? 0);
	return { hit: !!hit, expression: /^\{[^]*\}$/u.test(rest) ? rest.slice(1, -1) : rest ? JSON.stringify(rest) : '' };
}
export function breakpointAction({ mode, logMessage }: BreakpointTold): BreakpointAction {
	if (mode?.startsWith(breakpointModeStart)) try {
		const { suspend, hit, stack, log, once } = JSON.parse(mode.slice(breakpointModeStart.length)) as Partial<Record<keyof BreakpointAction, unknown>>;
		return { suspend: suspend === 'thread' || suspend === 'none' ? suspend : 'all', hit: hit === true, stack: stack === true, log: typeof log === 'string' ? log : '', once: once === true };
	} catch { /* It was not written here. */ }
	const { hit, expression } = debugLogParts(logMessage);
	return { suspend: logMessage ? 'none' : 'all', hit, stack: false, log: expression, once: false };
}
/** The message stays beside the mode, for a debugger that reads only that. One that stops must not have it: elsewhere it means going on. */
export function breakpointTold(where: string, { suspend, hit, stack, log, once }: BreakpointAction): { mode: string | undefined; logMessage: string | undefined } {
	const usual = suspend === 'all' && !hit && !stack && !log && !once;
	return { mode: usual ? undefined : breakpointModeStart + JSON.stringify({ suspend, ...hit && { hit }, ...stack && { stack }, ...log && { log }, ...once && { once } }), logMessage: suspend === 'none' ? debugLogMessage(where, hit, log) : undefined };
}

export type BreakpointKind = 'line' | 'method' | 'field' | 'exception';
/** `free` does not stop the program, `sure` was found in the running program, `bad` stands where there is no code. */
export interface BreakpointSight { kind: BreakpointKind; enabled: boolean; muted?: boolean; condition?: boolean; free?: boolean; sure?: boolean; bad?: boolean }
export function breakpointClass({ kind, enabled, muted, condition, free, sure, bad }: BreakpointSight): string {
	return `rb-bp rb-bp-${kind}${enabled ? '' : ' rb-bp-off'}${muted ? ' rb-bp-muted' : free ? ' rb-bp-free' : ''}${condition ? ' rb-bp-when' : ''}${enabled && !muted && (sure || bad) ? sure ? ' rb-bp-sure' : ' rb-bp-bad' : ''}`;
}
interface BreakpointKnown extends BreakpointTold { readonly enabled: boolean; readonly condition?: string; readonly hitCondition?: string; getId(): string }
interface BreakpointProgram { getDebugProtocolBreakpoint(id: string): { verified: boolean; message?: string } | undefined }
/** What our Java debugger says of a line without code (scripts/java-debug-breakpoint-actions-patch.js). One whose class is not loaded yet gets no word. */
const breakpointNoCode = 'No executable code found at this line';
export function breakpointSight(kind: BreakpointKind, point: BreakpointKnown, programs: readonly BreakpointProgram[], active: boolean): BreakpointSight {
	const answers = programs.flatMap(program => program.getDebugProtocolBreakpoint(point.getId()) ?? []);
	return { kind, enabled: point.enabled, muted: !active, condition: !!point.condition, free: breakpointAction(point).suspend === 'none', sure: answers.some(answer => answer.verified), bad: answers.some(answer => answer.message === breakpointNoCode) };
}
export const breakpointKindNames: Readonly<Record<BreakpointKind, string>> = { line: 'Line breakpoint', method: 'Method breakpoint', field: 'Field watchpoint', exception: 'Exception breakpoint' };
/** The lines of the tooltip of a mark. */
export function breakpointHover(where: string, sight: BreakpointSight, point: BreakpointTold & { readonly condition?: string; readonly hitCondition?: string }): string[] {
	const { condition, hitCondition } = point, action = breakpointAction(point), logs = [...action.hit ? ['"Breakpoint hit" message'] : [], ...action.stack ? ['Stack trace'] : [], ...action.log ? [action.log] : []];
	return [`${where}, ${breakpointKindNames[sight.kind]}`, ...condition ? [`Condition: ${condition}`] : [], ...hitCondition ? [`Pass count: ${hitCondition}`] : [], ...action.suspend === 'all' ? [] : [`Suspend: ${action.suspend === 'thread' ? 'Thread' : 'No'}`],
		...logs.length ? [`Log: ${logs.join(', ')}`] : [], ...sight.bad && sight.enabled && !sight.muted ? [breakpointNoCode] : []];
}
/** What an editor draws of a breakpoint: over the number of its line, or in the margin beside it. */
export function breakpointMarks(where: string, sight: BreakpointSight, point: BreakpointTold & { readonly condition?: string; readonly hitCondition?: string }, isOverNumber: boolean) {
	// Every sign may be part of a condition and none of them is Markdown.
	const words = { value: breakpointHover(where, sight, point).map(line => line.replace(/[\\`*_{}[\]()#+\-!~<>|&$]/gu, '\\$&')).join('\n\n') }, look = breakpointClass(sight);
	return { ...breakpointDrawn(look, isOverNumber), ...isOverNumber ? { lineNumberHoverMessage: words } : { glyphMarginHoverMessage: words } };
}
/** The mark alone. Over a number its glyph is not seen; a folded statement shows the glyphs of its hidden lines (rocketbrainCodeFolds.ts). */
export function breakpointDrawn(look: string, isOverNumber: boolean) {
	return isOverNumber ? { lineNumberClassName: `rb-bp-number ${look}`, glyphMarginClassName: `codicon-rocketbrain-breakpoint rb-bp-away ${look}`, zIndex: 0 } : { glyphMarginClassName: `codicon-rocketbrain-breakpoint ${look}`, zIndex: 9999 };
}
/** The text of a line is red while a hit would stop there. It is a decoration of its own: with the mark in it, each part of a wrapped line would get one. */
export const breakpointGrounds = (marks: readonly { readonly range: { readonly startLineNumber: number }; readonly options: { readonly glyphMarginClassName?: string | null } }[]) => marks.filter(({ options }) => !/ rb-bp-(?:off|muted|free)(?: |$)/u.test(options.glyphMarginClassName ?? '')).map(({ range: { startLineNumber: line } }) => ({
	range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 }, options: { description: 'rocketbrain-breakpoint-ground', isWholeLine: true, className: 'rb-bp-ground', stickiness: 1 /* never grows */ } }));
/** Where a click would set one. A mark that is there already is not covered. */
export const breakpointOffer = (isOverNumber: boolean) => isOverNumber ? { lineNumberClassName: 'rb-bp-offer' } : { glyphMarginClassName: 'codicon codicon-debug-hint' };

// Appearance > Breakpoints Over Line Numbers of the menu beside the text: the marks take the place of the numbers.
export const breakpointNumbersSetting = 'rocketbrain.editor.breakpointsOverLineNumbers';
/** The mark stands beside the text when the editor shows no numbers. */
export const isBreakpointOverNumber = (editor: { getLayoutInfo(): { readonly lineNumbersWidth: number } }, setting: unknown) => setting !== false && editor.getLayoutInfo().lineNumbersWidth > 0;
/** Where the text of a program that runs can come from. An older text in a comparison, or one that is made for a look at it, has another scheme. */
const breakpointPlaces = /^(?:file|jdt|debug|vscode-notebook-cell|vscode-remote|rocketbrain-ssh)$/u;
/** Whether a click on a number without a mark sets one. In SQL it selects the line, as the statements of a console seldom are for a debugger. */
export const isBreakpointByNumber = (isOverNumber: boolean, language: string, scheme: string) => isOverNumber && breakpointPlaces.test(scheme) && !/^(?:sql|rocketbrain-jdbc)$/u.test(language);

/** A member of a Java class and the line with its name. Types within types are joined by $, as the debugger names them. */
export interface JavaMember { readonly kind: 'method' | 'field'; readonly type: string; readonly name: string; readonly line: number; readonly local?: boolean }
const javaTypeWords = new Set(['class', 'interface', 'enum', 'record']), javaSides: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };
export function javaMembers(text: string): JavaMember[] {
	const code = javaTokens(text).filter(token => !['line', 'block', 'doc'].includes(token.kind)), found: JavaMember[] = []; let unit = '', at = 0, line = 1, read = 0;
	const lineOf = (token: JavaToken) => { if (token.start < read) { line = 1; read = 0; } for (; read < token.start; read++) if (text[read] === '\n') line++; return line; };
	const is = (index: number, value: string) => code[index]?.kind === 'sign' && code[index].value === value;
	// Behind the partner of a bracket; the bodies of the types inside are read on the way.
	const past = (index: number, type: string): number => {
		const closing = javaSides[code[index].value]; index++;
		while (index < code.length && !is(index, closing)) index = step(index, type);
		return index + 1;
	};
	// One token of a statement or an expression, or a whole bracket or class there.
	const step = (index: number, type: string): number => {
		const token = code[index], next = code[index + 1];
		if (token.kind === 'word' && javaTypeWords.has(token.value) && next?.kind === 'word' && !is(index - 1, '.')) {
			// Only the compiler knows the binary name of a class local to an expression or statement.
			const first = found.length, end = types(index, type);
			for (let at = first; at < found.length; at++) found[at] = { ...found[at], local: true };
			return end;
		}
		if (token.kind === 'word' && token.value === 'new') {
			// new Name<...>(...) { is the body of a class without a name.
			let end = index + 1; while (code[end]?.kind === 'word' || is(end, '.') || is(end, '@')) end++;
			if (is(end, '<')) for (let deep = 0; end < code.length;) { if (is(end, '<')) deep++; else if (is(end, '>')) deep--; end++; if (!deep) break; }
			if (is(end, '(')) { end = past(end, type); return is(end, '{') ? body(end, `${type}$`, false) : end; }
			return Math.max(end, index + 1);
		}
		return token.kind === 'sign' && javaSides[token.value] ? past(index, type) : index + 1;
	};
	// A type from its word on; gives back the place behind its body.
	const types = (index: number, outer: string): number => {
		const name = outer ? `${outer}$${code[index + 1].value}` : unit + code[index + 1].value, constants = code[index].value === 'enum'; index += 2;
		while (index < code.length && !is(index, '{')) { if (is(index, ';')) return index + 1; index = is(index, '(') ? past(index, name) : index + 1; }
		return index < code.length ? body(index, name, constants) : index;
	};
	const body = (index: number, type: string, constants: boolean): number => {
		index++;
		if (constants) while (index < code.length && !is(index, ';') && !is(index, '}')) index = is(index, '{') ? body(index, `${type}$`, false) : is(index, '(') ? past(index, type) : index + 1;
		while (index < code.length && !is(index, '}')) index = member(index, type);
		return index + 1;
	};
	const member = (index: number, type: string): number => {
		let name: JavaToken | undefined, words = 0;
		const field = () => { if (name && words > 1) found.push({ kind: 'field', type, name: name.value, line: lineOf(name) }); name = undefined; };
		for (; index < code.length; index++) {
			const token = code[index];
			if (token.kind === 'word') {
				if (javaTypeWords.has(token.value) && code[index + 1]?.kind === 'word' && !(token.value === 'record' && !is(index + 2, '(') && !is(index + 2, '<'))) return types(index, type);
				name = token; words++; continue;
			}
			if (token.kind !== 'sign') continue;
			if (token.value === '@') { if (code[index + 1]?.value === 'interface') continue; index++; while (is(index + 1, '.')) index += 2; if (is(index + 1, '(')) index = past(index + 1, type) - 1; continue; }
			if (token.value === ';') { field(); return index + 1; }
			if (token.value === '}') return index;
			// The braces of an initializer, of the short constructor of a record or of a class.
			if (token.value === '{') { if (name && words && name.value === type.slice(Math.max(type.lastIndexOf('$'), type.lastIndexOf('.')) + 1)) found.push({ kind: 'method', type, name: '<init>', line: lineOf(name) }); return past(index, type); }
			if (token.value === '(' && name) {
				found.push({ kind: 'method', type, name: words === 1 || name.value === type.slice(Math.max(type.lastIndexOf('$'), type.lastIndexOf('.')) + 1) && !returned(index) ? '<init>' : name.value, line: lineOf(name) });
				index = past(index, type); while (index < code.length && !is(index, '{') && !is(index, ';') && !is(index, '}')) index = is(index, '(') ? past(index, type) : index + 1;
				return is(index, '{') ? past(index, type) : is(index, ';') ? index + 1 : index;
			}
			if ((token.value === '=' || token.value === ',') && !angled(index)) {
				field();
				if (token.value === '=') { index++; while (index < code.length && !is(index, ';') && !is(index, '}') && !(is(index, ',') && !angled(index))) index = step(index, type); index--; }
			}
		}
		return index;
	};
	// Whether a comma stands within the angle brackets of a type: a name and an equals sign, a comma or the end follow behind a field's own.
	const angled = (index: number) => is(index, ',') && !(code[index + 1]?.kind === 'word' && ['=', ',', ';', '['].some(sign => is(index + 2, sign)) && !within(index));
	const within = (index: number) => { let deep = 0; for (let back = index - 1; back >= 0 && !is(back, ';') && !is(back, '{') && !is(back, '}'); back--) { if (is(back, '>') && !is(back - 1, '-')) deep++; else if (is(back, '<')) deep--; } return deep < 0; };
	// Whether a type stands before the name in front of this bracket: then it is a method with the name of its class.
	const returned = (index: number) => { const before = code[index - 2]; return before?.kind === 'word' && !/^(?:public|protected|private)$/u.test(before.value) || is(index - 2, ']'); };
	while (at < code.length) {
		if (code[at].value === 'package' && !unit) { let end = at + 1; while (code[end]?.kind === 'word' || is(end, '.')) unit += code[end++].value; unit += '.'; at = end; continue; }
		at = code[at].kind === 'word' && javaTypeWords.has(code[at].value) && code[at + 1]?.kind === 'word' ? types(at, '') : at + 1;
	}
	return found;
}
interface JavaTextModel { getVersionId(): number; getLanguageId(): string; getValue(): string; getLineContent(line: number): string }
const javaMembersKnown = new WeakMap<object, { version: number; members: JavaMember[] }>();
/** The members of an open Java file; read once for each state of its text. */
export function javaMembersOf(model: JavaTextModel): readonly JavaMember[] {
	if (model.getLanguageId() !== 'java') return [];
	const version = model.getVersionId(); let known = javaMembersKnown.get(model);
	if (known?.version !== version) { let members: JavaMember[] = []; try { members = javaMembers(model.getValue().replaceAll('\r\n', '\n')); } catch { /* A text that is being typed. */ } known = { version, members }; javaMembersKnown.set(model, known); }
	return known.members;
}

/** The same persistent watchpoint as Add Field Watchpoint in the Breakpoints dialog. */
export const fieldWatchpoint = (name: string): Parameters<IDebugService['addDataBreakpoint']>[0] => ({
	description: name, src: { type: 0, dataId: name }, canPersist: true,
	accessTypes: ['read', 'write', 'readWrite'], accessType: 'write'
});
export function toggleFieldWatchpoint(debug: IDebugService, model: JavaTextModel & { uri: { scheme: string } }, line: number): Promise<void> | undefined {
	if (!breakpointPlaces.test(model.uri.scheme)) return undefined;
	const here = javaMembersOf(model).filter(member => member.line === line);
	const [field] = here;
	if (here.length === 1 && field.kind === 'field' && !field.local && !field.type.includes('$$') && !field.type.endsWith('$')) {
		const name = `${field.type}#${field.name}`;
		const existing = debug.getModel().getDataBreakpoints().find(point => point.description === name);
		return existing ? debug.removeDataBreakpoints(existing.getId()) : debug.addDataBreakpoint(fieldWatchpoint(name));
	}
	return undefined;
}
// A name before a bracket, with nothing in front of it that only a statement has. Most lines need no look at the whole text.
const javaHeadLine = /^[^=;"'()]*[\w$]\s*(?:\(|\{\s*$)/u, javaStatementLine = /^\s*(?:\}\s*)?(?:if|for|while|switch|catch|try|do|else|return|throw|new|super|this|synchronized)\b(?!.*\bsynchronized\s+[\w$<])/u;
/** The debugger makes a breakpoint of the method from one on the line with its name. */
export const breakpointLineKind = (model: JavaTextModel, line: number): 'line' | 'method' => {
	if (model.getLanguageId() !== 'java') return 'line'; const text = model.getLineContent(line); if (!javaHeadLine.test(text) || javaStatementLine.test(text)) return 'line';
	return javaMembersOf(model).some(member => member.kind === 'method' && member.line === line) ? 'method' : 'line';
};
/** The line of a method breakpoint or a field watchpoint, which know a class and a member. */
export const breakpointMemberLine = (model: JavaTextModel, kind: 'method' | 'field', named: string): number | undefined => {
	const [type, name] = named.split('#'); return javaMembersOf(model).find(member => member.kind === kind && member.type === type && member.name === name)?.line;
};
// END ROCKETBRAIN BREAKPOINT LOOK
