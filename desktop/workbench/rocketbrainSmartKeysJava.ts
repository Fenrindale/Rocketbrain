// BEGIN ROCKETBRAIN SMART KEYS JAVA
// Enter, Backspace, End and the typed signs of a Java editor as IntelliJ IDEA 2026.3 has them (docs/desktop-04860-smart-keys.md): what
// becomes of a text and its caret. Every line of the text ends with \n. Nothing here knows the editor.

/** What is put in place of a part of the text, and where the caret stands afterwards. */
export interface SmartEdit { readonly start: number; readonly end: number; readonly text: string; readonly caret: number }
export interface SmartOptions { readonly unit: number; readonly closeBrace?: boolean; readonly closeComment?: boolean; readonly stub?: boolean }

type JavaKind = 'word' | 'number' | 'string' | 'char' | 'text' | 'line' | 'block' | 'doc' | 'sign';
export interface JavaToken { readonly kind: JavaKind; readonly start: number; readonly end: number; readonly value: string; readonly open?: boolean }

const isJavaWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}_$]/u.test(char);
export const smartBlanks = (count: number) => ' '.repeat(Math.max(0, count));
/** Whether a backslash takes the sign at a place for itself: one that is itself behind a backslash does not. */
const isJavaEscaped = (text: string, at: number) => { let from = at; while (text[from - 1] === '\\') from--; return (at - from) % 2 === 1; };
/**
 * Whether a comment runs into the next one, so that it was never closed. The slash and star of a path begin none, and none begins
 * between lines that all have their star. A comment with nothing on its first line may just have been begun above some code: there one
 * right behind a word counts as well, when it is closed on its own line.
 */
const isJavaRunOn = (comment: string) => (/(?<![\p{L}\p{N}*\/.])\/\*/u.test(comment.slice(2)) || /^\/\*+[^\S\n]*\n[\s\S]*\/\*[^\n]*$/u.test(comment)) && !/^[^\n]*(?:\n[^\S\n]*\*[^\n]*)+$/u.test(comment);
/** The words and signs of a text. A comment that was never closed ends with its line. */
export function javaTokens(text: string): JavaToken[] {
	const found: JavaToken[] = [];
	for (let at = 0; at < text.length;) {
		const char = text[at], start = at;
		if (/\s/u.test(char)) { at++; continue; }
		let kind: JavaKind = 'sign', open = false;
		if (text.startsWith('//', at)) { kind = 'line'; const end = text.indexOf('\n', at); at = end < 0 ? text.length : end; }
		else if (text.startsWith('/*', at)) {
			kind = text.startsWith('/**', at) && text[at + 3] !== '/' ? 'doc' : 'block';
			const end = text.indexOf('*/', at + 2);
			if (end < 0 || isJavaRunOn(text.slice(at, end + 2))) { open = true; const line = text.indexOf('\n', at); at = line < 0 ? text.length : line; } else at = end + 2;
		} else if (text.startsWith('"""', at)) { kind = 'text'; let end = text.indexOf('"""', at + 3); while (end > 0 && isJavaEscaped(text, end)) end = text.indexOf('"""', end + 1); open = end < 0; at = end < 0 ? text.length : end + 3; }
		else if (char === '"' || char === '\'') {
			kind = char === '"' ? 'string' : 'char'; at++;
			while (at < text.length && text[at] !== char && text[at] !== '\n') at += text[at] === '\\' ? 2 : 1;
			open = text[at] !== char; at = Math.min(text.length, open ? at : at + 1);
		} else if (/[\p{L}_$]/u.test(char)) { kind = 'word'; while (isJavaWord(text[at])) at++; }
		else if (/\d/u.test(char)) { kind = 'number'; while (/[\p{L}\p{N}_.]/u.test(text[at] ?? '')) at++; }
		else at += text.startsWith('->', at) || text.startsWith('::', at) ? 2 : 1;
		found.push({ kind, start, end: at, value: text.slice(start, at), ...open ? { open } : {} });
	}
	return found;
}

/** The places of a Java text that Enter asks for. */
class JavaPlaces {
	readonly code: readonly JavaToken[];
	private readonly partner = new Map<number, number>();
	readonly missing: number;
	constructor(readonly text: string, readonly tokens: readonly JavaToken[], readonly unit: number) {
		this.code = tokens.filter(token => !['line', 'block', 'doc'].includes(token.kind));
		const stack: number[] = []; let missing = 0;
		this.code.forEach((token, index) => {
			if (token.kind !== 'sign') return;
			if ('([{'.includes(token.value)) stack.push(index);
			else if (')]}'.includes(token.value)) {
				const wanted = '([{'[')]}'.indexOf(token.value)];
				// A bracket that was never closed doesn't keep the braces around it from their partners.
				while (stack.length && this.code[stack.at(-1)!].value !== wanted && (token.value === '}' || this.code[stack.at(-1)!].value !== '{')) if (this.code[stack.pop()!].value === '{') missing++;
				if (stack.length && this.code[stack.at(-1)!].value === wanted) { const from = stack.pop()!; this.partner.set(from, index); this.partner.set(index, from); }
			}
		});
		this.missing = missing + stack.filter(index => this.code[index].value === '{').length;
	}
	column(at: number) { return at - this.text.lastIndexOf('\n', at - 1) - 1; }
	lineStart(at: number) { return this.text.lastIndexOf('\n', at - 1) + 1; }
	indent(at: number) { let end = this.lineStart(at), width = 0; for (; this.text[end] === ' ' || this.text[end] === '\t'; end++) width += this.text[end] === '\t' ? this.unit - width % this.unit : 1; return width; }
	is(index: number, value: string) { const token = this.code[index]; return token !== undefined && token.kind !== 'string' && token.kind !== 'char' && token.value === value; }
	/** The last word or sign that ends at a place or before it. */
	before(at: number) { let low = 0, high = this.code.length; while (low < high) { const middle = (low + high) >> 1; if (this.code[middle].end <= at) low = middle + 1; else high = middle; } return low - 1; }
	pair(index: number) { return this.partner.get(index); }
	/** The bracket around a place, looked for from the word before it. */
	around(index: number): number {
		for (let at = index; at >= 0; at--) {
			const token = this.code[at]; if (token.kind !== 'sign') continue;
			if (')]}'.includes(token.value)) { const from = this.partner.get(at); if (from !== undefined) at = from; } else if ('([{'.includes(token.value)) return at;
		}
		return -1;
	}
	/** Whether the braces around a place all have their partners, as far out as a call or the file goes: then a typed } is the one that is there. */
	isWhole(at: number): boolean {
		let open = this.around(this.before(at)), up = open; if (!this.is(open, '{')) return false;
		while (this.is(up = this.around(open - 1), '{')) open = up;
		// In a call the brace that is missing took the partner of one outside. The bracket of the call stands before that, and has none.
		const end = this.partner.get(open); return end !== undefined && (up < 0 || !this.code.slice(open, end).some((token, index) => token.kind === 'sign' && ')]'.includes(token.value) && !this.partner.has(open + index)));
	}
	/** Whether a brace holds the values of an array. */
	isArray(brace: number): boolean {
		if (!this.is(brace, '{')) return false;
		if (this.is(brace - 1, '=') || this.is(brace - 1, ']')) return true;
		if (!this.is(brace - 1, ',') && !this.is(brace - 1, '{') && !this.is(brace - 1, '(')) return false;
		const up = this.around(brace - 1); return up >= 0 && (this.isArray(up) || this.is(up, '(') && this.is(up - 2, '@'));
	}
	/** The word a bracket belongs to: if, for, switch… or the name of a method. */
	private owner(open: number) { return this.code[open - 1]?.kind === 'word' ? this.code[open - 1].value : ''; }
	/** The first word of the statement that a word stands in. */
	first(index: number): number {
		let start = index;
		for (let at = index; at >= 0; at--) {
			const token = this.code[at];
			if (token.kind === 'sign') {
				if (token.value === ';') break;
				if (token.value === ')' || token.value === ']') {
					const from = this.partner.get(at);
					if (from !== undefined) {
						// Behind the head of an if, for or while a statement of its own begins; so it does behind an annotation, which stays with it.
						if (token.value === ')' && at < index && ['if', 'for', 'while', 'switch', 'synchronized'].includes(this.owner(from)) && !this.is(at + 1, '{') && !this.is(at + 1, '.')) break;
						at = from;
					}
				} else if (token.value === '}') {
					const from = this.partner.get(at), next = this.code[at + 1];
					// A block ends the statement before; the body of a lambda or of an anonymous class, and the values of an array, are inside one.
					if (from === undefined || at === index || !(next && ['.', ')', ',', ';', ']'].includes(next.value) || this.isArray(from))) { if (at === index && from !== undefined && (this.isArray(from) || this.inside(from))) { at = from; start = at; continue; } break; }
					at = from;
				} else if (token.value === '{') { if (!this.isArray(at)) break; }
				else if (token.value === ':' && this.isLabel(at)) break;
			} else if (at < index && (token.value === 'else' || token.value === 'do') && token.kind === 'word') break;
			start = at;
		}
		return start;
	}
	/** Whether the brace of a lambda or an anonymous class stands inside an expression. */
	private inside(brace: number) { return this.is(brace - 1, '->') || this.creation(brace) >= 0; }
	/** The `new` of the anonymous class that a brace opens, or -1. */
	private creation(brace: number): number {
		let at = this.is(brace - 1, ')') ? (this.partner.get(brace - 1) ?? 0) - 1 : -1;
		while (at > 0 && (this.code[at].kind === 'word' && !this.is(at, 'new') || ['.', '<', '>', ',', '?', '[', ']'].some(sign => this.is(at, sign)))) at--;
		return this.is(at, 'new') ? at : -1;
	}
	/** Whether one of some words stands in the head of what a brace opens. */
	private isNamed(brace: number, words: readonly string[]) { for (let at = Math.max(0, this.first(brace - 1)); at < brace; at++) if (this.code[at].kind === 'word' && words.includes(this.code[at].value)) return true; return false; }
	/** Whether a place is among the constants of an enum, before the semicolon that ends them. */
	private isAmongConstants(index: number) {
		const up = this.around(index); if (up < 0 || !this.is(up, '{') || !this.isNamed(up, ['enum'])) return false;
		for (let at = index; at > up; at--) { if (this.is(at, ';')) return false; const from = this.partner.get(at); if (from !== undefined && from < at) at = from; } return true;
	}
	/**
	 * The word that the head of a block begins with: of a class, a method or a statement, the parameters of a lambda, the `new` of an
	 * anonymous class, the word switch, which may stand in an expression. A head can run over several lines; what stands in its block
	 * and the brace that closes it go by the line of this word, not by that of the {. A block without a head has only its brace.
	 */
	private head(brace: number): number {
		if (this.is(brace - 1, '->') && !this.isLabel(brace - 1)) return this.is(brace - 2, ')') ? this.partner.get(brace - 2) ?? brace : Math.max(0, brace - 2);
		const creation = this.creation(brace); if (creation >= 0) return creation;
		let start = brace;
		for (let at = brace - 1; at >= 0; at--) {
			const { kind, value } = this.code[at];
			if (kind === 'word' && (['if', 'else', 'for', 'while', 'do', 'switch', 'try', 'catch', 'finally'].includes(value) || value === 'synchronized' && this.is(at + 1, '('))) return this.leading(at);
			if (kind === 'sign') {
				if (value === ')' || value === ']') at = this.partner.get(at) ?? at;
				else if ('([{};:'.includes(value) || value === '->' && at < brace - 1 || value === ',' && this.isAmongConstants(at)) break;
			}
			start = at;
		}
		return start;
	}
	/** The statement that a line begins with: behind the head of an if, for or while another one may stand on the line where that ends. */
	private leading(index: number): number {
		const open = this.is(index - 1, ')') ? this.partner.get(index - 1) : undefined; if (open === undefined || !['if', 'for', 'while'].includes(this.owner(open))) return index;
		return this.text.slice(this.code[index - 1].end, this.code[index].start).includes('\n') ? index : this.leading(open - 1);
	}
	/** Whether a colon ends the label of a case. */
	isLabel(colon: number) {
		for (let at = colon - 1; at >= 0; at--) {
			const token = this.code[at]; if (token.kind === 'word' && (token.value === 'case' || token.value === 'default')) return true;
			if (token.kind === 'sign' && [';', '{', '}', '?', ':', '->'].includes(token.value)) return false;
		}
		return false;
	}
	/** The word of the label that a colon ends in a switch, and where such a label stands: one step in. */
	label(colon: number): { readonly word: number; readonly width: number } | undefined {
		if (!this.is(colon, ':') || !this.isLabel(colon)) return undefined;
		let word = colon - 1; while (word >= 0 && !this.is(word, 'case') && !this.is(word, 'default')) word--;
		const brace = this.around(word - 1); if (word < 0 || brace < 0 || !this.is(brace, '{') || !this.is(brace - 1, ')') || this.owner(this.partner.get(brace - 1) ?? -1) !== 'switch') return undefined;
		return { word, width: this.statement(brace) + this.unit };
	}
	/** The indentation of the statement a word stands in, and of the head that a brace belongs to. */
	statement(index: number) { const token = this.code[this.is(index, '{') && !this.isArray(index) ? this.head(index) : this.first(index)]; return token ? this.indent(token.start) : 0; }
	/** The indentation of what stands in the block around a place. */
	block(index: number): number {
		const brace = this.around(index); if (brace < 0) return 0; if (!this.is(brace, '{')) return this.statement(brace);
		const base = this.statement(brace); if (this.isArray(brace)) return base + 2 * this.unit;
		// Statements stand one level deeper than their case.
		if (this.is(brace - 1, ')') && this.owner(this.partner.get(brace - 1) ?? -1) === 'switch') for (let at = index; at > brace; at--) { const from = this.partner.get(at); if (from !== undefined && from < at) { at = from; continue; } if (this.is(at, '->')) break; if (this.is(at, ':') && this.isLabel(at)) return base + 2 * this.unit; }
		return base + this.unit;
	}
	/** Whether an annotation, with or without values, ends at a word. */
	isAnnotation(index: number) { let at = this.is(index, ')') ? (this.partner.get(index) ?? 0) - 1 : index; while (at > 1 && this.code[at].kind === 'word' && this.is(at - 1, '.')) at -= 2; return this.code[at]?.kind === 'word' && this.is(at - 1, '@') && !this.is(at, 'interface'); }
	/** The indentation of a new line between two words. next: whether something follows the caret on its line. */
	line(prev: number, next: JavaToken | undefined, isSplit = false): number {
		if (prev < 0) return 0;
		const token = this.code[prev], around = this.around(prev), isIn = (value: string) => around >= 0 && this.is(around, value);
		if (next?.value === '}' && next.kind === 'sign') { const from = this.partner.get(this.code.indexOf(next)); if (from !== undefined) return this.statement(from); }
		if (this.is(prev, ';') && !isIn('(') || this.is(prev, '{') && !this.isArray(prev)) return this.block(prev);
		if (this.is(prev, '}')) { const from = this.partner.get(prev); if (from === undefined || !this.isArray(from) && !this.inside(from)) return this.block(prev); }
		if (this.is(prev, ':') && this.isLabel(prev)) return this.block(prev);
		if (this.isAnnotation(prev) && !isIn('(')) return this.block(prev);
		if (this.is(prev, ',') && isIn('{') && !this.isArray(around)) return this.block(prev);
		if (isIn('(')) {
			const opener = this.code[around], after = this.code[around + 1];
			if (next?.value === ')' && this.partner.get(around) !== undefined && this.code[this.partner.get(around)!] === next && prev !== around) return this.statement(prev);
			// The parameters of a method and the parts of a for stand below the first one.
			if (prev !== around && after && !this.text.slice(opener.end, after.start).includes('\n') && (this.owner(around) === 'for' || this.isHead(around))) return this.column(after.start);
			return this.statement(prev) + 2 * this.unit;
		}
		if (this.is(prev, ')') && !isIn('[')) { const from = this.partner.get(prev); if (from !== undefined && ['if', 'for', 'while'].includes(this.owner(from)) && !(this.owner(from) === 'while' && this.isDo(from)) && next?.value !== ';' && next?.value !== '{') return this.statement(from) + this.unit; }
		if (token.kind === 'word' && (token.value === 'else' || token.value === 'do') && next?.value !== '{') return this.indent(token.start) + this.unit;
		if (next?.value === '{' && next.kind === 'sign') return this.statement(prev);
		// A name that Enter cuts in two makes a second statement.
		if (isSplit) return this.block(prev);
		return this.statement(prev) + 2 * this.unit;
	}
	private isDo(open: number) { const brace = this.partner.get(open - 2); return this.is(open - 2, '}') && brace !== undefined && this.is(brace - 1, 'do'); }
	/** Whether a parenthesis opens the parameters of a declared method. */
	private isHead(open: number) {
		if (this.code[open - 1]?.kind !== 'word' || ['if', 'for', 'while', 'switch', 'catch', 'synchronized', 'try', 'return'].includes(this.owner(open))) return false;
		const brace = this.around(open - 1), before = this.code[open - 2]; if (brace >= 0 && !this.is(brace, '{') || !before || before.value === '.' || before.value === 'new' || before.value === '=' || before.value === '->') return false;
		return brace < 0 ? this.is(open - 2, 'record') : this.isNamed(brace, ['class', 'interface', 'enum', 'record']);
	}
}

/** The tags of the description of what is declared behind a place, in the order of the original: a method, a constructor, a type. */
export function docTags(text: string): string[] {
	const code = javaTokens(text).filter(token => !['line', 'block', 'doc'].includes(token.kind)); let at = 0; const types: string[] = [];
	const skip = (open: string, close: string) => { let depth = 0; do { if (code[at].value === open) depth++; else if (code[at].value === close) depth--; at++; } while (at < code.length && depth > 0); };
	const annotations = () => { while (code[at]?.value === '@' && code[at + 1]?.value !== 'interface') { at += 2; while (code[at]?.value === '.') at += 2; if (code[at]?.value === '(') skip('(', ')'); } };
	const typeNames = () => { if (code[at]?.value !== '<') return; let depth = 0, isName = true; do { const { value, kind } = code[at]; if (value === '<') depth++; else if (value === '>') depth--; else if (value === ',' && depth === 1) isName = true; else if (kind === 'word' && depth === 1 && isName) { types.push(value); isName = false; } at++; } while (at < code.length && depth > 0); };
	const modifiers = () => { for (;;) { annotations(); if (code[at]?.kind === 'word' && ['public', 'protected', 'private', 'static', 'final', 'abstract', 'native', 'synchronized', 'strictfp', 'default', 'sealed'].includes(code[at].value)) at++; else if (code[at]?.value === 'non' && code[at + 1]?.value === '-') at += 3; else return; } };
	const parameters = () => {
		const names: string[] = []; let depth = 0, angle = 0, last = '';
		do { const { value, kind } = code[at]; if (value === '(') depth++; else if (value === ')') { depth--; if (!depth && last) names.push(last); } else if (value === '<') angle++; else if (value === '>') angle--; else if (value === ',' && depth === 1 && !angle) { names.push(last); last = ''; } else if (kind === 'word' && depth === 1 && !angle) last = value; at++; } while (at < code.length && depth > 0);
		return names;
	};
	modifiers(); const own = code[at]?.value;
	if (['class', 'interface', 'enum'].includes(own) || own === 'record' && code[at + 1]?.kind === 'word' && ['(', '<'].includes(code[at + 2]?.value)) {
		at += 2; typeNames(); const names = own === 'record' && code[at]?.value === '(' ? parameters() : []; return [...names.map(name => `@param ${name}`), ...types.map(name => `@param <${name}>`)];
	}
	typeNames(); modifiers(); const start = at; let angle = 0;
	while (at < code.length && !(code[at].value === '(' && !angle)) { const { value } = code[at]; if (value === '<') angle++; else if (value === '>') angle--; else if ([';', '=', '{', '}'].includes(value) || value === ',' && !angle) return []; at++; }
	if (at >= code.length || code[at - 1]?.kind !== 'word') return [];
	const isConstructor = at - start === 1, isVoid = at - start === 2 && code[start].value === 'void', names = parameters(), thrown: string[] = [];
	if (code[at]?.value === 'throws') { let name = ''; for (at++; at < code.length && ![';', '{'].includes(code[at].value); at++) if (code[at].value === ',') { thrown.push(name); name = ''; } else name += code[at].value; if (name) thrown.push(name); }
	return [...names.map(name => `@param ${name}`), ...isConstructor || isVoid ? [] : ['@return'], ...types.map(name => `@param <${name}>`), ...thrown.map(name => `@throws ${name}`)];
}

/** What Enter does at a place, or nothing where the editor's own Enter is right. */
export function javaEnter(text: string, at: number, options: SmartOptions): SmartEdit | undefined {
	const { unit } = options, tokens = javaTokens(text), places = new JavaPlaces(text, tokens, unit);
	const make = (start: number, end: number, before: string, after = ''): SmartEdit => ({ start, end, text: before + after, caret: start + before.length });
	const lineEnd = (from: number) => { const end = text.indexOf('\n', from); return end < 0 ? text.length : end; }, past = (from: number) => { let end = from; while (text[end] === ' ' || text[end] === '\t') end++; return end; };
	const around = tokens.find(token => token.start < at && (at < token.end || token.open && at === token.end || token.kind === 'line' && at === token.end)), rest = text.slice(at, lineEnd(at));
	if (around && ['line', 'block', 'doc'].includes(around.kind)) {
		const column = places.column(around.start), indent = places.indent(around.start), isOwnLine = column === indent, line = places.lineStart(at), isFirst = line <= around.start;
		if (around.kind === 'line') {
			if (at < around.start + 2 || !rest.trim()) return undefined;
			// Behind code the caret stays before the slashes.
			return isOwnLine ? make(at, past(at), `\n${smartBlanks(indent)}// `) : { start: at, end: past(at), text: `\n${smartBlanks(indent)}// `, caret: at + 1 + indent };
		}
		const pad = smartBlanks(column + 1);
		if (around.kind === 'doc' && at >= around.start + 3) {
			if (around.open) {
				if (options.closeComment === false) return make(at, at, `\n${pad}* `);
				const tags = options.stub !== false && at === around.start + 3 && !rest.trim() ? docTags(text.slice(lineEnd(at))) : []; return make(at, past(at), `\n${pad}* `, `${tags.map(tag => `\n${pad}* ${tag}`).join('')}\n${pad}*/`);
			}
			if (isFirst) return make(at, at, `\n${pad}* `);
			const [, head, star, tag] = /^([ \t]*)(\*[ \t]?)?((?:@param[ \t]+\S+|@return|@throws[ \t]+\S+|@exception[ \t]+\S+)[ \t]+)?/u.exec(text.slice(line, at))!; if (star === undefined) return undefined;
			return make(at, past(at), `\n${head}*${smartBlanks(tag?.length ?? 1)}`);
		}
		if (around.kind === 'block' && at >= around.start + 2) {
			if (around.open) return options.closeComment === false ? undefined : make(at, at, `\n${smartBlanks(indent)}`, `\n${pad}*/`);
			const star = /^([ \t]*)\*(?!\/)/u.exec(isFirst ? '' : text.slice(line, at)); if (star) return make(at, at, `\n${star[1]}* `);
			return make(at, past(at), `\n${smartBlanks(isFirst ? column : places.indent(at))}${text.slice(at, past(at))}`);
		}
		return undefined;
	}
	if (around?.kind === 'text' && !around.open) return at < around.start + 3 || at > around.end - 3 ? undefined : make(at, past(at), `\n${smartBlanks(places.indent(at))}${text.slice(at, past(at))}`);
	const inside = places.code.indexOf(around!);
	if (around?.kind === 'string' && !around.open) {
		if (/(?:^|[^\\])(?:\\\\)*\\$/u.test(text.slice(around.start, at))) return undefined;
		const pad = smartBlanks(places.statement(inside) + 2 * unit), isCalled = places.is(inside + 1, '.');
		const before = `${isCalled ? '(' : ''}${text.slice(around.start, at)}" +\n${pad}"`; return make(around.start, around.end, before, text.slice(at, around.end) + (isCalled ? ')' : ''));
	}
	if (around && ['string', 'char', 'text'].includes(around.kind)) return undefined;
	// Between words and signs; a name may be cut in two.
	const isSplit = around?.kind === 'word' || around?.kind === 'number', prev = isSplit ? inside : places.before(at), end = past(at), follows = end < lineEnd(at) ? places.code.find(token => token.end > at) : undefined, next = follows && follows.start < lineEnd(at) ? follows : undefined;
	const isBlank = !text.slice(places.lineStart(at), at).trim();
	// On an empty line and before the first word of one Enter only adds a line of the same depth.
	if (isBlank && !(next?.value === '}' && next.kind === 'sign')) return undefined;
	if (prev < 0) return undefined;
	if (places.is(prev, '{') && !tokens.some(token => token.start >= places.code[prev].end && token.end <= at)) {
		const isArray = places.isArray(prev), base = places.statement(prev), body = base + (isArray ? 2 : 1) * unit, from = places.pair(prev);
		if (next?.value === '}' && next.kind === 'sign' && from !== undefined && places.code[from] === next) return make(at, end, `\n${smartBlanks(body)}`, `\n${smartBlanks(base)}`);
		if (places.missing > 0 && options.closeBrace !== false) {
			// What follows a lambda or an anonymous class stands behind the new brace; other code goes into it.
			const isTail = !next || /^[);,\].]/u.test(next.value) && next.kind === 'sign', line = lineEnd(at), code = text.slice(end, line);
			return isTail ? make(at, end, `\n${smartBlanks(body)}`, `\n${smartBlanks(base)}}`) : { start: at, end: line, text: `\n${smartBlanks(body)}${code}\n${smartBlanks(base)}}`, caret: at + 1 + body };
		}
		return make(at, end, `\n${smartBlanks(body)}`);
	}
	const indent = places.line(prev, next, isSplit);
	return make(at, end, `\n${smartBlanks(indent)}`);
}

/** The indentation a line should have by what stands above it. */
export function javaIndent(text: string, at: number, unit: number): number {
	const tokens = javaTokens(text), places = new JavaPlaces(text, tokens, unit), start = places.lineStart(at), prev = places.before(start); if (prev < 0) return 0;
	const end = text.indexOf('\n', at), next = places.code[prev + 1]; return places.line(prev, next && next.start < (end < 0 ? text.length : end) ? next : undefined);
}

/** Backspace before the first word of a line: to the depth the line should have, and from there to the line above. */
export function javaBackspace(text: string, at: number, unit: number): SmartEdit | undefined {
	const start = text.lastIndexOf('\n', at - 1) + 1, before = text.slice(start, at);
	if (at > 0 && ['{}', '<>'].includes(text.slice(at - 1, at + 1))) return { start: at - 1, end: at + 1, text: '', caret: at - 1 };
	if (!start || before.trim() || text[at] === ' ' || text[at] === '\t' || javaTokens(text).some(token => token.start < at && at < token.end && ['doc', 'block', 'text'].includes(token.kind))) return undefined;
	const wanted = javaIndent(text, at, unit); if (before.replace(/\t/gu, smartBlanks(unit)).length > wanted) return { start, end: at, text: smartBlanks(wanted), caret: start + wanted };
	let above = start - 1; while (above > 0 && (text[above - 1] === ' ' || text[above - 1] === '\t')) above--;
	// An empty line above goes, and the line keeps its depth.
	if (text[above - 1] === '\n' || !above) return { start: above, end: at, text: smartBlanks(wanted), caret: above + wanted };
	return { start: above, end: at, text: '', caret: above };
}

/**
 * The quote that closes a typed one where Code OSS leaves it out: behind a word, a number or a string, and before another string. In a
 * string or a comment it stays alone, and so it does before a name, a bracket or a dot. The one that ends a literal whose last sign is
 * another quote, as in '"', stands behind a literal that is still open and begins none. Behind a backslash Code OSS types no quote over the
 * one that is there; where that backslash is itself written with another one, as in "a\\", the quote ends the literal like any other.
 */
export function typedQuote(text: string, at: number, sign: string, tokensOf: (text: string) => readonly { readonly kind: string; readonly start: number; readonly end: number; readonly open?: boolean }[] = javaTokens): SmartEdit | undefined {
	const next = text[at], before = text[at - 2], isOther = next !== undefined && '"\'`'.includes(next) && next !== sign, isBehind = before !== undefined && '"\'`'.includes(before) && before !== sign;
	if (before === '\\' && next === sign && !isJavaEscaped(text, at - 1)) return tokensOf(text.slice(0, at - 1) + text.slice(at)).some(token => token.start < at - 1 && token.end === at && !token.open && text[token.start] === sign) ? { start: at, end: at + 1, text: '', caret: at } : undefined;
	if (!isJavaWord(before) && !isBehind && !isOther || next !== undefined && !isOther && !/[\s;,)\]}]/u.test(next)) return undefined;
	const around = tokensOf(text.slice(0, at - 1) + text.slice(at)).find(token => token.start < at - 1 && at - 1 <= token.end);
	return !around || ['word', 'number', 'sign'].includes(around.kind) || isBehind && around.end === at - 1 && !around.open && !['line', 'block', 'doc'].includes(around.kind) ? { start: at, end: at, text: sign, caret: at } : undefined;
}

const voidTags = new Set(['area', 'base', 'basefont', 'br', 'col', 'embed', 'frame', 'hr', 'img', 'input', 'isindex', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

/** JavaDoc closes a start tag on the current line, except inside an inline
 * tag or where @param names a type parameter. Keep the spelling of the tag. */
function closeDocTag(text: string, at: number, token: JavaToken): SmartEdit | undefined {
	const block = token.kind === 'doc';
	if (!block && !(token.kind === 'line' && token.value.startsWith('///'))) return undefined;
	const start = Math.max(token.start + 3, text.lastIndexOf('\n', at - 1) + 1);
	const line = text.slice(start, at - 1), open = line.lastIndexOf('<');
	if (open < 0 || open < line.lastIndexOf('>') || line.endsWith('/') || /^[!/?]/u.test(line.slice(open + 1))) return undefined;
	if (/^\s*\**\s*@param\s+$/u.test(line.slice(0, open))) return undefined;
	let depth = 0;
	for (let i = token.start + 3; i < start + open; i++) {
		if (text[i] === '{' && (depth || text[i + 1] === '@')) depth++;
		else if (depth && text[i] === '}') depth--;
	}
	const name = line.slice(open + 1).split(/\s/u, 1)[0];
	if (depth || voidTags.has(name.toLowerCase())) return undefined;
	return { start: at, end: at, text: `</${name}>`, caret: at };
}

/** What a typed sign brings with it, seen from right behind it: the sign that closes it, a semicolon behind the call, a generic type. */
export function javaTyped(text: string, at: number, sign: string, unit = 4, closeTag = true): SmartEdit | undefined {
	if (sign === '\'' || sign === '"' && text[at - 2] !== '"') return typedQuote(text, at, sign); if (sign === '}' && text[at] !== '}') return undefined;
	if (sign === '"') {
		if (text.slice(at - 3, at) !== '"""' || text[at - 4] === '"' || text[at - 4] === '\\') return undefined;
		const tokens = javaTokens(text), own = tokens.find(token => token.kind === 'text' && token.start === at - 3); if (!own || !own.open && text.slice(at, own.end).includes('\n')) return undefined;
		let end = at; while (text[end] === '"') end++; const places = new JavaPlaces(text, tokens, unit), pad = `\n${smartBlanks(places.statement(places.code.indexOf(own)) + 2 * unit)}`; return { start: at, end, text: `${pad}"""`, caret: at + pad.length };
	}
	const tokens = javaTokens(text), own = tokens.findIndex(token => token.start < at && at <= token.end); if (own < 0) return undefined;
	if (tokens[own].kind !== 'sign') return sign === '>' && text[at - 1] === '>' && closeTag ? closeDocTag(text, at, tokens[own]) : undefined;
	const code = tokens.filter(token => !['line', 'block', 'doc'].includes(token.kind)), index = code.indexOf(tokens[own]), before = code[index - 1], line = text.indexOf('\n', at), rest = text.slice(at, line < 0 ? text.length : line);
	if (sign === '{' && (before?.value === '=' || before?.value === ']' || before?.value === '->') && !isJavaWord(rest.trimStart()[0]) && !/^[-+*\/%"']/u.test(rest)) return { start: at, end: at, text: '}', caret: at };
	// A closing brace goes over the one that is there, whether it came with its partner, with Enter or was typed.
	if (sign === '}') { const was = text.slice(0, at - 1) + text.slice(at); return new JavaPlaces(was, javaTokens(was), unit).isWhole(at - 1) ? { start: at, end: at + 1, text: '', caret: at } : undefined; }
	if (sign === '<' && before?.kind === 'word' && /^\p{Lu}/u.test(before.value) && before.end === at - 1 && !isJavaWord(rest[0])) return { start: at, end: at, text: '>', caret: at };
	if (sign === '>' && rest[0] === '>') { let depth = 0; for (const token of code) { if (token.start >= at + 1 || token.start < text.lastIndexOf('\n', at - 1)) continue; if (token.value === '<') depth++; else if (token.value === '>') depth--; } return depth < 0 ? { start: at, end: at + 1, text: '', caret: at } : undefined; }
	// A semicolon in the head of a for stays there; another one is not doubled, and that of a call goes behind it.
	if (sign === ';') { let at = index - 1, depth = 0; for (; at >= 0 && !(code[at].value === '(' && !depth) && ![';', '{', '}'].includes(code[at].value); at--) if (code[at].value === ')') depth++; else if (code[at].value === '(') depth--; if (code[at]?.value === '(' && code[at - 1]?.value === 'for' || code[at]?.value === ';' && code.slice(0, at).some((token, place) => token.value === 'for' && code[place + 1]?.value === '(' && !code.slice(place + 2, at).some(other => other.value === '{' || other.value === ')'))) return undefined; }
	if (sign === ';' && rest[0] === ';') return { start: at, end: at + 1, text: '', caret: at };
	if (sign === ';' && /^\)+[ \t]*$/u.test(rest)) { const tail = rest.trimEnd(); return { start: at - 1, end: at + tail.length, text: `${tail};`, caret: at + tail.length }; }
	return undefined;
}

/** A line that a typed sign moves: the blanks from start to end give way to width of them. */
export interface ClosedLine { readonly start: number; readonly end: number; readonly width: number }

/**
 * What a typed } or the colon of a case label does to its line, at every caret: the brace goes under the line that the head of its
 * block begins on, the label one step into its switch. Code before them on the line keeps them where they are. blocks counts the
 * braces that closed a block on a line of their own: the formatter lays such a block out afterwards, but not the values of an array.
 */
export function javaClosing(text: string, carets: readonly number[], sign: string, unit: number): { readonly lines: readonly ClosedLine[]; readonly blocks: number } {
	const places = new JavaPlaces(text, javaTokens(text), unit), lines: ClosedLine[] = []; let blocks = 0;
	for (const at of carets) {
		const index = places.before(at), token = places.code[index]; if (!token || token.end !== at || !places.is(index, sign)) continue;
		let first = token, width = 0;
		if (sign === '}') { const from = places.pair(index); if (from === undefined || places.isArray(from)) continue; width = places.statement(from); }
		else { const label = places.label(index); if (!label) continue; first = places.code[label.word]; width = label.width; }
		const start = places.lineStart(first.start); if (text.slice(start, first.start).trim() || text.slice(first.start, token.start).includes('\n')) continue;
		if (sign === '}') blocks++;
		if (places.indent(first.start) !== width && !lines.some(line => line.start === start)) lines.push({ start, end: first.start, width });
	}
	return { lines, blocks };
}
// Settings > Editor > General > Smart Keys, Use "CamelHumps" words (docs/desktop-05980-typing-and-saving.md)
export const caretHumpsKey = 'rocketbrain.editor.smartKeys.camelHumps';
/**
 * Whether a part of a name begins (or ends) at a place inside of it: before a capital behind a small letter or a digit, before the last of
 * several capitals when a small letter follows, and at the underscores and dollar signs, which end the part before them: max_|row, max|_row.
 */
export function isHumpEdge(name: string, at: number, isStart: boolean): boolean {
	const before = name[at - 1], after = name[at]; if (before === undefined || after === undefined) return false;
	if (/\p{Lu}/u.test(after) && (/[\p{Ll}\p{Nd}]/u.test(before) || /\p{Lu}/u.test(before) && /\p{Ll}/u.test(name[at + 1] ?? ''))) return true;
	const [sign, other] = isStart ? [before, after] : [after, before]; return sign === '_' && other !== '_' || sign === '$' && /[\p{L}\p{Nd}]/u.test(other);
}
/** The part of a name around a place in it, or nothing when that is all of it. Right behind a part the next one goes with it, as there. */
export function humpAround(name: string, at: number): [number, number] | undefined {
	let start = Math.min(at, name.length), end = Math.min(at, name.length) + 1; while (start > 0 && !isHumpEdge(name, start, true)) start--;
	while (end < name.length && !isHumpEdge(name, end, false)) end++; end = Math.min(end, name.length); return start > 0 || end < name.length ? [start, end] : undefined;
}
// END ROCKETBRAIN SMART KEYS JAVA
