import { debugPlainCode, debugValue } from './rocketbrainDebugText.js';
import type { DebugFrameInfo } from './rocketbrainDebugText.js';
import type { IDebugSession, IExpression, IStackFrame } from '../contrib/debug/common/debug.js';

// BEGIN ROCKETBRAIN DEBUG VIEWS
// How the values of a paused Java program are shown: Settings > Debugger > Data Views > Java, its Java Type Renderers and the class level
// watches, as IntelliJ IDEA 2026.3 does it (docs/desktop-05710-debugger-views.md). The engine knows four of the options
// (src/java/debug-views.js); the others are a matter of what it answered.

export const debugViewsSetting = 'rocketbrain.java.debugger.dataViews', debugTextsSetting = 'rocketbrain.java.debugger.toStringFor', debugRenderersSetting = 'rocketbrain.java.debugger.typeRenderers';
export const debugSortSetting = 'rocketbrain.debug.sortValues', debugInlineSetting = 'rocketbrain.debug.inlineValues';
const debugUsualViews = { declaredType: false, objectIds: true, syntheticFields: true, valFieldsAsLocals: true, staticFields: false, staticFinalFields: false, qualifiedNames: false, hexValues: false, hideNulls: true, collectionView: true, toStringView: true, typeOfStrings: false, scrollToNewLocals: true };
export type DebugViewOptions = typeof debugUsualViews & { textsOf?: string[]; sort: boolean; muted: boolean; renderers: DebugRenderer[] };
export interface DebugRendererRow { name?: string; expression: string }
// `children`: the expression whose parts stand below the object, or expressions of its own with a row for each.
export interface DebugRenderer { name: string; type: string; enabled?: boolean; showType?: boolean; label?: string; children?: string | DebugRendererRow[]; appendDefault?: boolean }
const debugWords = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && !!item.trim()) : [];
export function readDebugRenderers(raw: unknown): DebugRenderer[] {
	return (Array.isArray(raw) ? raw : []).filter(item => item && typeof item === 'object' && typeof item.type === 'string' && item.type).map(item => ({ ...item, name: typeof item.name === 'string' ? item.name : item.type,
		label: typeof item.label === 'string' && item.label.trim() ? item.label : undefined, children: typeof item.children === 'string' && item.children.trim() ? item.children
			: Array.isArray(item.children) ? item.children.filter((row: unknown) => typeof (row as DebugRendererRow)?.expression === 'string' && !!(row as DebugRendererRow).expression.trim()) : undefined }));
}
export function readDebugViews(setting: (key: string) => unknown, muted = false): DebugViewOptions {
	const raw = setting(debugViewsSetting), saved = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const views = Object.fromEntries(Object.entries(debugUsualViews).map(([key, usual]) => [key, typeof saved[key] === 'boolean' ? saved[key] : usual])) as typeof debugUsualViews, off = new Set(debugWords(saved.inactiveToStringClasses));
	return { ...views, sort: setting(debugSortSetting) === true, muted, renderers: muted ? [] : readDebugRenderers(setting(debugRenderersSetting)).filter(item => item.enabled !== false),
		...setting(debugTextsSetting) === 'listed' && { textsOf: debugWords(saved.toStringClasses).filter(item => !off.has(item)) } };
}
/** What the engine has to know of them. */
export const debugEngineViews = (views: DebugViewOptions) => ({ statics: views.staticFields, qualified: views.qualifiedNames, collections: views.collectionView && !views.muted, strings: views.toStringView && !views.textsOf && !views.muted });

// A class level watch is a renderer of that name with one more expression.
export function addClassWatch(raw: unknown, type: string, expression: string): DebugRenderer[] {
	const list = readDebugRenderers(raw), at = list.findIndex(item => item.type === type && item.enabled !== false && typeof item.children !== 'string');
	if (at < 0) return [{ name: type, type, children: [{ expression }], appendDefault: true }, ...list];
	return list.map((item, index) => index !== at ? item : { ...item, children: [...Array.isArray(item.children) ? item.children : [], { expression }], appendDefault: Array.isArray(item.children) ? item.appendDefault : true });
}
// Without an expression the watch goes, and with its last one a renderer that does nothing else.
export function changeClassWatch(raw: unknown, renderer: DebugRenderer, index: number, expression?: string): DebugRenderer[] {
	const list = readDebugRenderers(raw), at = list.findIndex(item => JSON.stringify(item) === JSON.stringify(renderer));
	return list.flatMap((item, place) => {
		if (place !== at || !Array.isArray(item.children)) return [item];
		const children = item.children.flatMap((row, number) => number !== index ? [row] : expression ? [{ ...row, expression }] : []);
		return children.length || item.label ? [{ ...item, children: children.length ? children : undefined }] : [];
	});
}

// Settings > Debugger > Stepping: what Step Into goes past, which the list of the frames may leave out too.
export const debugStepFiltersSetting = 'rocketbrain.java.stepFilters';
/** Whether a frame is hidden by the stepping filters. `name` is as the debugger gives it, `Main$Part.run(int)`, and `folder` the package of its file. */
export function createDebugFrameFilter(raw: unknown): ((name: string, folder: string) => boolean) | undefined {
	const set = (raw && typeof raw === 'object' ? raw : {}) as { hideFrames?: unknown; useSkipClasses?: unknown; skipSynthetics?: unknown }, off = new Set(debugWords((raw as { inactiveClasses?: unknown } | undefined)?.inactiveClasses));
	if (set.hideFrames === false) return undefined; const patterns = set.useSkipClasses === false ? [] : debugWords((raw as { skipClasses?: unknown } | undefined)?.skipClasses).filter(item => !off.has(item));
	return (name, folder) => {
		const [, type = '', method = ''] = /^(?:(.+)\.)?([^.()]+)(?:\(.*\))?$/u.exec(name) ?? [], full = folder && !type.startsWith(`${folder}.`) ? `${folder}.${type}` : type; if (!type) return false;
		return set.skipSynthetics === true && /^access\$\d+$/u.test(method) || patterns.some(item => item.startsWith('*') ? full.endsWith(item.slice(1)) : item.endsWith('*') ? full.startsWith(item.slice(0, -1)) : full === item);
	};
}

export interface DebugShown { type?: string; text: string; kind: 'text' | 'number' | 'plain' }
interface DebugMarked { readonly type?: string; readonly value: string; readonly presentationHint?: { attributes?: string[] } }
const debugTypeMark = 'rocketbrain:', debugShort = (type: string) => type.slice(type.lastIndexOf('.') + 1);
/** The full name of a value's class, which src/java/debug-views.js sends along. */
export const debugFullType = (item: DebugMarked): string | undefined => (item.presentationHint?.attributes?.find(name => name.startsWith(debugTypeMark))?.slice(debugTypeMark.length) ?? item.type)?.replace(/\[\d+\]/gu, '[]');
const debugBits: Record<string, number> = { byte: 8, short: 16, int: 32, long: 64 }, debugPlainType = /^(?:byte|short|int|long|char|float|double|boolean|void)$/u;
const debugLetters: Record<string, string> = { '\n': '\\n', '\r': '\\r', '\t': '\\t', '\b': '\\b', '\f': '\\f', '\0': '\\u0000', '\'': '\\\'', '\\': '\\\\' };
/** A value as the window writes it. */
export function debugShown(item: DebugMarked, views: Pick<DebugViewOptions, 'hexValues' | 'objectIds'> & { readonly typeOfStrings?: boolean }): DebugShown {
	const { value: raw, type = '' } = item;
	// The engine gives a string without the number of its object.
	if (views.typeOfStrings && raw.startsWith('"') && /^(?:java\.lang\.)?String$/u.test(type)) return { type, text: raw, kind: 'text' };
	if (type === 'char' && raw.length === 1) { const code = raw.charCodeAt(0); return { text: `'${debugLetters[raw] ?? raw}' ${views.hexValues ? `(0x${code.toString(16).toUpperCase()})` : code}`, kind: 'text' }; }
	const bits = debugBits[type]; if (bits && views.hexValues && /^-?\d+$/u.test(raw)) return { text: `${raw} (0x${BigInt.asUintN(bits, BigInt(raw)).toString(16).toUpperCase()})`, kind: 'number' };
	const shown = debugValue(raw); return shown.type && !views.objectIds ? { ...shown, type: shown.type.replace(/@\d+$/u, '') } : shown;
}

const debugNoType = /^(?:var|return|new|throw|else|case|yield|assert|instanceof|final|import|package|goto|do|extends|implements)$/u, debugLang = /^(?:Object|String|Number|Integer|Long|Short|Byte|Double|Float|Character|Boolean|CharSequence|Iterable|Comparable|Runnable|Thread|Class|Enum|Record|Throwable|Exception|RuntimeException|Error|StringBuilder|StringBuffer|AutoCloseable|Void)$/u;
/** The type a local variable is declared with, as the source has it: the debugger is not told. `var` and the letters of a lambda have none. */
export function debugDeclaredType(source: string, first: number, line: number, name: string): string | undefined {
	const lines = debugPlainCode(source).split('\n'), known = new RegExp(`(?:^|[\\s(,{;])([\\p{L}_$][\\p{L}\\p{N}_$.]*(?:\\s*<[^;=()]*>)?(?:\\s*\\[\\s*\\])*(?:\\s*\\.\\.\\.)?)\\s+${name.replace(/\$/gu, '\\$&')}(?![\\p{L}\\p{N}_$])((?:\\s*\\[\\s*\\])*)\\s*(?:[=;:,)]|$)`, 'u');
	// The head of a method stands above its first line of code.
	for (let at = Math.min(line, lines.length); at > 0 && at >= first - 12; at--) {
		const text = lines[at - 1], found = known.exec(text), type = found?.[1].replace(/<.*>/u, '').replace(/\s+/gu, '').replace(/\.\.\.$/u, '[]'); if (!found || !type || debugNoType.test(type) || text.slice(0, found.index + 1).trimEnd().endsWith('|')) continue;
		return type + found[2].replace(/\s+/gu, '');
	}
	return undefined;
}
/** The full name of a type in a file, as far as its imports tell. */
export function debugImported(source: string, type: string, runtime?: string): string {
	const [, name, rest] = /^([^[]*)(.*)$/u.exec(type)!; if (name.includes('.') || debugPlainType.test(name)) return type;
	const told = new RegExp(`^\\s*import\\s+([\\p{L}\\p{N}_$.]+\\.${name.replace(/\$/gu, '\\$&')})\\s*;`, 'mu').exec(source)?.[1]; if (told) return told + rest;
	const own = runtime?.replace(/\[\]/gu, ''); return own && debugShort(own).split('$').at(-1) === name ? own + rest : debugLang.test(name) ? `java.lang.${name}${rest}` : type;
}

const debugOwnWords = /^(?:new|instanceof|return|true|false|null|super|if|else|switch|case|default|for|while|do|throw|int|long|short|byte|char|float|double|boolean|void|final|var|class|yield)$/u;
/** An expression written for an object of a class, as the frame has to evaluate it. */
export function debugOnObject(expression: string, object: string, type: string | undefined, fields: ReadonlySet<string>): string {
	const path = /^[\p{L}\p{N}_$.]+$/u.test(object) ? object : `(${object})`, target = type && !/\[\]$|\$\d/u.test(type) && !debugPlainType.test(type) ? `((${type.replace(/(?<=[\p{L}\p{N}_])\$(?=[\p{L}_])/gu, '.')})${path})` : path;
	// Found in the code without its strings, changed in the text itself, so that what stands in quotes stays as it is.
	const plain = debugPlainCode(expression); let result = '', from = 0;
	for (const found of plain.matchAll(/(?<![\p{L}\p{N}_$])([\p{L}_$][\p{L}\p{N}_$]*)(\s*\()?/gu)) {
		const [, name, call] = found, before = plain.slice(0, found.index).trimEnd(); if (/(?:\.|::)$/u.test(before) || /(?<![\p{L}\p{N}_$])new$/u.test(before)) continue;
		if (name !== 'this' && (debugOwnWords.test(name) || !call && !fields.has(name))) continue;
		result += expression.slice(from, found.index) + target + (name === 'this' ? '' : '.'); from = found.index + (name === 'this' ? 4 : 0);
	}
	return result + expression.slice(from);
}

export interface DebugMember { name: string; type: string; owner: string; static: boolean; final: boolean }
/** What `Class.getDeclaredFields` says, in the order of the class. */
export function debugMembers(text: string): DebugMember[] {
	return text.split(', ').flatMap(item => { const [, words = '', type, owner, name] = /^(?:(.+) )?(\S+) (\S+)\.([^.\s]+)$/u.exec(item.trim()) ?? []; return name ? [{ name, type, owner, static: /\bstatic\b/u.test(words), final: /\bfinal\b/u.test(words) }] : []; });
}

// The block of statements around a line, for Step Out of Code Block. In the body of a method there is none: the method is left then.
export function debugBlock(source: string, line: number): { first: number; last: number } | undefined {
	const code = debugPlainCode(source), lines = code.split('\n'); if (line < 1 || line > lines.length) return undefined;
	const start = lines.slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0), at = start + lines[line - 1].search(/\S|$/u), lineOf = (offset: number) => code.slice(0, offset).split('\n').length;
	let depth = 0, open = at - 1;
	for (; open >= 0; open--) { if (code[open] === '}') depth++; else if (code[open] === '{' && depth-- === 0) break; }
	if (open < 0) return undefined;
	let close = open + 1; for (let inside = 1; close < code.length; close++) { if (code[close] === '{') inside++; else if (code[close] === '}' && --inside === 0) break; }
	let head = code.slice(0, open).trimEnd(), from = head.length;
	if (head.endsWith(')')) { let round = 0; do { from--; if (head[from] === ')') round++; else if (head[from] === '(') round--; } while (from > 0 && round); head = head.slice(0, from).trimEnd(); }
	const word = /(?:^|[^\p{L}\p{N}_$])(if|for|while|switch|catch|synchronized|try|else|do|finally)$/u.exec(head)?.[1], arrow = head.endsWith('->') && /(?:^|[;{}\s])(?:case\b(?:(?!->)[^;{}])*|default\s*)->$/u.test(head);
	// What is left are methods, classes and lambdas, and a block with nothing before it.
	if (!word && !arrow && !/[;{}]$/u.test(head)) return undefined;
	if (!word && !arrow && debugClassBody(code, open)) return undefined;
	const loop = word === 'for' || word === 'while' || word === 'do'; let last = lineOf(close);
	if (word === 'do') last = lineOf(code.indexOf(';', close) < 0 ? close : code.indexOf(';', close));
	// A loop comes back to its head; the head of any other block is outside of it.
	return { first: Math.min(line, loop ? lineOf(head.length - word!.length) : lineOf(open) + (lineOf(open) < line ? 1 : 0)), last: Math.max(line, last) };
}
// A block without a head: a piece of a method, or the initializer of a class.
function debugClassBody(code: string, open: number): boolean {
	let depth = 0, at = open - 1; for (; at >= 0; at--) { if (code[at] === '}') depth++; else if (code[at] === '{' && depth-- === 0) break; }
	return at < 0 || /(?:^|[^\p{L}\p{N}_$])(?:class|interface|enum|record)\s[^;{}]*$/u.test(code.slice(0, at)) || /(?:^|[^\p{L}\p{N}_$])new\s[^;{}]*\)\s*$/u.test(code.slice(0, at));
}

export interface DebugViewRow { name: string; label: string; expression?: IExpression; shown?: DebugShown; declared?: string; icon?: 'static' | 'watch'; note?: string; watch?: { renderer: DebugRenderer; index: number } }
export interface DebugViewFrame { info?: DebugFrameInfo; source?: string; that?: IExpression }
export type DebugLook = ReturnType<typeof createDebugLook>;
interface DebugClass { members: DebugMember[]; whole: boolean; next: string }
const debugClasses = new WeakMap<IDebugSession, Map<string, Promise<unknown>>>(), debugSynthetic = /^(?:this|val|arg)\$|^\$(?:assertionsDisabled$|VALUES$|SwitchMap\$|SWITCH_TABLE\$)/u;
/** The values of one frame, seen with the options of the moment. */
export function createDebugLook(views: DebugViewOptions, session: IDebugSession, frame: IStackFrame, java: boolean, expression: (name: string) => IExpression & { evaluate(session: IDebugSession, frame: IStackFrame, context: string): Promise<void>; readonly available?: boolean }) {
	const about: DebugViewFrame = {}, known = debugClasses.get(session) ?? new Map<string, Promise<unknown>>(); debugClasses.set(session, known);
	const once = <T>(key: string, make: () => Promise<T>) => { let value = known.get(key) as Promise<T> | undefined; if (!value) known.set(key, value = make()); return value; };
	const text = async (code: string) => { const answer = await session.evaluate(code, frame.frameId, 'clipboard').catch(() => undefined), said = answer?.body?.result; return said === undefined ? undefined : said.replace(/^"([\s\S]*)"$/u, '$1'); };
	const path = (item: IExpression) => (item as { evaluateName?: string }).evaluateName || item.name;
	const object = (item: IExpression) => /^[\p{L}_$][^\s"@]*@\d+/u.test(item.value) || /^"/u.test(item.value) && !!item.hasChildren;
	// The fields of a class, its own and then those of the classes above it, as far as they are asked for.
	const classOf = async (item: IExpression, wanted: (found: DebugMember[]) => boolean): Promise<DebugMember[] | undefined> => {
		const type = debugFullType(item), members: DebugMember[] = []; if (!java || !type || !object(item) || type.endsWith('[]')) return undefined;
		const at = path(item), start = /^[\p{L}\p{N}_$.]+$/u.test(at) ? at : `(${at})`; let level = `${start}.getClass()`;
		for (let depth = 0; depth < 12; depth++, level += '.getSuperclass()') {
			const read = await once(`${type}#${depth}`, async (): Promise<DebugClass | undefined> => { const said = await text(`${level}.getSuperclass() + " " + java.util.Arrays.toString(${level}.getDeclaredFields())`), found = /^(?:class (\S+)|null) \[([\s\S]*)\]$/u.exec(said ?? ''); return found ? { members: debugMembers(found[2]), next: found[1] ?? '', whole: true } : undefined; });
			if (!read) { known.delete(`${type}#${depth}`); return members.length ? members : undefined; }
			members.push(...read.members); if (!read.next || read.next === 'java.lang.Object' || !wanted(members)) break;
		}
		return members;
	};
	const isA = async (item: IExpression, name: string): Promise<boolean> => {
		const type = debugFullType(item); if (!type || !object(item)) return false; if (type === name || name === 'java.lang.Object') return true;
		if (name.startsWith('*') ? type.endsWith(name.slice(1)) : name.endsWith('*') && type.startsWith(name.slice(0, -1))) return true;
		return !/[*[\]]/u.test(name) && /^[\p{L}\p{N}_$.]+$/u.test(name) && once(`${type}<${name}`, async () => await text(`(Object) (${path(item)}) instanceof ${name.replace(/(?<=[\p{L}\p{N}_])\$(?=[\p{L}_])/gu, '.')}`) === 'true');
	};
	const rendererOf = async (item: IExpression) => { for (const renderer of java ? views.renderers : []) if (await isA(item, renderer.type)) return renderer; return undefined; };
	const onObject = async (code: string, item: IExpression) => debugOnObject(code, path(item), debugFullType(item), new Set((await classOf(item, () => true) ?? await item.getChildren().catch(() => [])).map(member => member.name)));
	const evaluated = async (code: string, name = code) => { const value = expression(code); await value.evaluate(session, frame, 'watch').catch(() => undefined); if (name !== code) Object.assign(value, { evaluateName: code }); return value; };
	const typed = (type: string) => views.qualifiedNames ? type : debugShort(type);

	/** The text of a value, with what its renderer or toString says. */
	const shown = async (item: IExpression): Promise<DebugShown> => {
		const usual = debugShown(item as DebugMarked, views); if (!java || !usual.type) return usual;
		const renderer = await rendererOf(item);
		if (renderer?.label || renderer?.showType === false) { const said = renderer.label ? await text(`String.valueOf(${await onObject(renderer.label, item)})`) : usual.text; return { type: renderer.showType === false ? undefined : usual.type, text: said ?? 'Cannot evaluate the expression of the renderer', kind: renderer.label ? 'plain' : usual.kind }; }
		// A boxed number has its value whatever is turned off.
		if (/^(?:java\.lang\.)?(?:Integer|Long|Short|Byte|Double|Float|Character|Boolean)(?:@|$)/u.test(usual.type) && !usual.text) { const inner = (await item.getChildren().catch(() => [])).find(child => child.name === 'value'); return inner ? { ...usual, text: inner.value, kind: 'number' } : usual; }
		const whole = usual.text === 'null' && !views.collectionView, listed = !usual.text && views.toStringView && !views.muted && views.textsOf?.length && !debugFullType(item)?.endsWith('[]');
		if (!whole && !listed) return usual;
		if (listed) { let found = false; for (const name of views.textsOf!) if (found ||= await isA(item, name)) break; if (!found) return usual; }
		const said = await text(`String.valueOf(${path(item)})`); return said === undefined ? { ...usual, text: '' } : { ...usual, text: `"${said}"`, kind: 'text' };
	};
	/** The rows below a value. */
	const rows = async (parent: IExpression, list: readonly IExpression[]): Promise<DebugViewRow[]> => {
		const usual = (child: IExpression): DebugViewRow => ({ name: child.name, label: child.name, expression: child }); if (!java) return list.map(usual);
		const renderer = await rendererOf(parent), own: DebugViewRow[] = [];
		if (renderer?.children && typeof renderer.children === 'string') { const value = await evaluated(await onObject(renderer.children, parent), renderer.children); return value.available === false ? [{ name: '!', label: '', note: value.value }] : rows(value, await value.getChildren()); }
		if (Array.isArray(renderer?.children)) for (const [index, row] of renderer.children.entries()) own.push({ name: `watch:${index}`, label: row.name || row.expression, expression: await evaluated(await onObject(row.expression, parent), row.expression), icon: 'watch', watch: { renderer, index } });
		if (own.length && !renderer?.appendDefault) return own;
		const numbered = (child: IExpression) => /^(?:\d+|\[\d+\.\.\d+\])$/u.test(child.name), parts = list.filter(numbered).map(usual), left = views.hideNulls ? parts.filter(row => row.expression!.value !== 'null') : parts;
		if (left.length < parts.length) own.push({ name: 'nulls', label: '', note: 'Not showing null elements' }); own.push(...left);
		let fields = list.filter(child => !numbered(child)); if (!fields.length) return own;
		if (fields.length === 1 && fields[0].name === 'Class has no fields') fields = [];
		const isThat = !!about.that && !!about.info?.type.includes('$') && debugFullType(parent) === about.info.type && parent.value === about.that.value;
		if (!views.syntheticFields) fields = fields.filter(child => !debugSynthetic.test(child.name));
		// Inside of the class that caught them they stand among the variables.
		else if (views.valFieldsAsLocals && isThat) fields = fields.filter(child => !child.name.startsWith('val$'));
		const simple = (child: IExpression) => child.name.replace(/ \([^)]*\)$/u, ''), ownerOf = (child: IExpression) => / \(([^)]*)\)$/u.exec(child.name)?.[1], names = new Set(fields.map(simple));
		const members = fields.length > 1 || views.declaredType || views.staticFields ? await classOf(parent, found => { const seen = new Set(found.map(item => item.name)); return [...names].some(name => !seen.has(name)) || new Set(fields.map(simple)).size < fields.length; }) ?? [] : [];
		const memberOf = (child: IExpression) => { const owner = ownerOf(child); return members.find(item => item.name === simple(child) && (!owner || debugShort(item.owner) === debugShort(owner))); }, place = (child: IExpression) => { const at = members.indexOf(memberOf(child)!); return at < 0 ? members.length : at; };
		if (views.staticFields && !views.staticFinalFields) fields = fields.filter(child => { const member = memberOf(child); return !member?.static || !member.final; });
		const label = (child: IExpression) => views.valFieldsAsLocals && child.name.startsWith('val$') ? child.name.slice(4) : child.name;
		fields = views.sort ? [...fields].sort((a, b) => label(a).localeCompare(label(b))) : [...fields].sort((a, b) => Number(!!memberOf(b)?.static) - Number(!!memberOf(a)?.static) || place(a) - place(b));
		if (!fields.length && !own.length) return [{ name: 'none', label: '', note: 'No fields to display' }];
		return [...own, ...fields.map(child => { const member = memberOf(child); return { ...usual(child), label: label(child), ...views.declaredType && member && { declared: typed(member.type) }, ...member?.static && { icon: 'static' as const } }; })];
	};
	return {
		views, about, shown, rows,
		/** What the class around the frame caught, which reads like its variables. */
		async caught(): Promise<DebugViewRow[]> {
			const { that, info } = about; if (!java || !that || !info?.type.includes('$') || !views.syntheticFields || !views.valFieldsAsLocals || debugFullType(that) !== info.type) return [];
			const list = (await that.getChildren().catch(() => [])).filter(child => child.name.startsWith('val$')), members = list.length && views.declaredType ? await classOf(that, () => false) : undefined;
			return list.map(child => { const type = members?.find(item => item.name === child.name)?.type; return { name: child.name, label: child.name.slice(4), expression: child, ...type && { declared: typed(type) } }; });
		},
		/** The type a variable is declared with. A plain value has the type of its variable. */
		declared(item: IExpression): string | undefined {
			if (!java || !views.declaredType) return undefined; if (item.type && debugPlainType.test(item.type)) return item.type;
			const { source, info } = about, type = source && debugDeclaredType(source, info && info.first > 0 ? info.first : Math.max(1, frame.range.startLineNumber - 200), frame.range.startLineNumber, item.name);
			return type ? views.qualifiedNames ? debugImported(source!, type, debugFullType(item)) : debugShort(type) : undefined;
		},
		/** The static fields come behind the variables of a static method, which has a row of its own for them. */
		isStatic(item: IExpression, all: readonly IExpression[]): boolean { return java && views.staticFields && !!about.info?.static && about.info.fields.some(field => field.static && field.name === item.name) && !all.slice(all.indexOf(item) + 1).some(other => other.name === item.name); },
	};
}
// END ROCKETBRAIN DEBUG VIEWS
