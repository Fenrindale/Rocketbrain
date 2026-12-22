import { smartBlanks, type SmartEdit, type SmartOptions } from './rocketbrainSmartKeysJava.js';

// BEGIN ROCKETBRAIN SMART KEYS SQL
// Enter and End of a SQL editor as DataGrip 2026.3 has them (docs/desktop-04860-smart-keys.md): a string goes on with ||, a comment as a
// comment, and what comes next stands below the part of the statement it belongs to. Every line of the text ends with \n.

export interface SqlSmartOptions extends SmartOptions { readonly dialect?: string; readonly concatenate?: boolean; readonly closeBlock?: boolean }
type SqlKind = 'word' | 'number' | 'string' | 'name' | 'line' | 'block' | 'sign';
interface SqlToken { readonly kind: SqlKind; readonly start: number; readonly end: number; readonly value: string; readonly upper: string; readonly open?: boolean }

const sqlWordSet = (text: string) => new Set(text.split(' '));
/** The words that begin a part of a statement. */
const sqlClauseWords = sqlWordSet('SELECT FROM WHERE GROUP HAVING ORDER LIMIT OFFSET FETCH UNION INTERSECT EXCEPT MINUS SET VALUES WITH INSERT UPDATE DELETE RETURNING WINDOW');
const sqlJoinWords = sqlWordSet('JOIN LEFT RIGHT INNER CROSS FULL NATURAL ON USING STRAIGHT_JOIN');
/** Words after which the statement goes on. */
const sqlOpeningWords = sqlWordSet('SELECT DISTINCT ALL FROM WHERE BY HAVING LIMIT OFFSET SET VALUES INTO UPDATE JOIN ON USING AS CASE WHEN THEN ELSE IN LIKE BETWEEN IS NOT INSERT DELETE CREATE TABLE VIEW');
const sqlOperators = new Set(['=', '+', '-', '*', '/', '%', '<', '>', '<=', '>=', '<>', '!=', '||', '::']);

export function smartSqlTokens(text: string, isMySql: boolean): SqlToken[] {
	const found: SqlToken[] = [];
	for (let at = 0; at < text.length;) {
		const char = text[at], start = at; if (/\s/u.test(char)) { at++; continue; }
		let kind: SqlKind = 'sign', open = false; const lineEnd = () => { const end = text.indexOf('\n', at); return end < 0 ? text.length : end; };
		if (text.startsWith('--', at) && (!isMySql || /\s/u.test(text[at + 2] ?? ' ')) || isMySql && char === '#') { kind = 'line'; at = lineEnd(); }
		else if (text.startsWith('/*', at)) { kind = 'block'; const end = text.indexOf('*/', at + 2), again = text.indexOf('/*', at + 2); if (end < 0 || again >= 0 && again < end) { open = true; at = lineEnd(); } else at = end + 2; }
		else if ('\'"`['.includes(char) && !(char === '[' && isMySql)) {
			const close = char === '[' ? ']' : char; kind = char === '\'' || char === '"' && isMySql ? 'string' : 'name'; at++;
			while (at < text.length) { if (text[at] === close) { if (text[at + 1] !== close || close === ']') break; at += 2; } else at += text[at] === '\\' && isMySql && close !== '`' ? 2 : 1; }
			open = at >= text.length; at = Math.min(text.length, at + 1);
		} else if (/[\p{L}_]/u.test(char)) { kind = 'word'; while (/[\p{L}\p{N}_$]/u.test(text[at] ?? '')) at++; }
		else if (/\d/u.test(char)) { kind = 'number'; while (/[\p{L}\p{N}_.]/u.test(text[at] ?? '')) at++; }
		else at += sqlOperators.has(text.slice(at, at + 2)) ? 2 : 1;
		const value = text.slice(start, at); found.push({ kind, start, end: at, value, upper: kind === 'word' ? value.toUpperCase() : value, ...open ? { open } : {} });
	}
	return found;
}

/** The words of a statement around a place, by the parentheses they stand in. */
class SqlPlaces {
	readonly code: readonly SqlToken[];
	constructor(readonly text: string, tokens: readonly SqlToken[], readonly unit: number) { this.code = tokens.filter(token => token.kind !== 'line' && token.kind !== 'block'); }
	column(at: number) { return at - this.text.lastIndexOf('\n', at - 1) - 1; }
	indent(at: number) { const line = this.text.lastIndexOf('\n', at - 1) + 1; return /^[ \t]*/u.exec(this.text.slice(line, at))![0].replace(/\t/gu, smartBlanks(this.unit)).length; }
	before(at: number) { let found = -1; while (found + 1 < this.code.length && this.code[found + 1].end <= at) found++; return found; }
	is(index: number, ...names: string[]) { const token = this.code[index]; return !!token && (token.kind === 'word' || token.kind === 'sign') && names.includes(token.upper); }
	/** The parenthesis around a place, looked for from the word before it, or the first word of the statement. */
	level(index: number): { open: number; first: number } {
		let depth = 0, at = index;
		for (; at >= 0; at--) { if (this.is(at, ';')) break; if (this.is(at, ')')) depth++; else if (this.is(at, '(')) { if (!depth) return { open: at, first: at + 1 }; depth--; } }
		return { open: -1, first: at + 1 };
	}
	/** The words from the start of a level up to a place that are not in parentheses of their own. */
	*own(first: number, index: number) { let depth = 0; for (let at = first; at <= index; at++) { if (this.is(at, '(')) { if (!depth) yield at; depth++; } else if (this.is(at, ')')) { depth--; if (!depth) yield at; } else if (!depth) yield at; } }
	/** The indentation of the statement: that of its first line. */
	base(index: number) { let { open, first } = this.level(index); while (open >= 0) ({ open, first } = this.level(open - 1)); const token = this.code[first]; return token ? this.indent(token.start) === this.column(token.start) ? this.column(token.start) : this.indent(token.start) : 0; }
}

interface SqlBlock { readonly at: number; readonly close: string }
/** The blocks of a stored program that a place stands in: BEGIN, IF … THEN, LOOP, WHILE and REPEAT. */
function sqlBlocksAt(places: SqlPlaces, index: number): SqlBlock[] {
	const { code } = places, open: SqlBlock[] = []; let isProgram = false, begins = true, starts = '';
	for (let at = 0; at <= index; at++) {
		const token = code[at]; if (begins) { starts = token.upper; begins = false; }
		if (token.kind === 'word') {
			if (['TRIGGER', 'PROCEDURE', 'FUNCTION', 'EVENT'].includes(token.upper) && !open.length && starts === 'CREATE') isProgram = true;
			else if (token.upper === 'BEGIN' && isProgram) { open.push({ at, close: 'end;' }); begins = true; }
			else if (open.length && token.upper === 'THEN' && ['IF', 'ELSEIF'].includes(starts)) { if (starts === 'IF') open.push({ at, close: 'end if;' }); begins = true; }
			else if (open.length && ['DO', 'LOOP'].includes(token.upper) && !places.is(at - 1, 'END')) { open.push({ at, close: token.upper === 'DO' ? 'end while;' : 'end loop;' }); begins = true; }
			else if (open.length && token.upper === 'ELSE' && starts !== 'SELECT' && open.at(-1)!.close === 'end if;') begins = true;
			else if (token.upper === 'END' && open.length && starts === 'END') open.pop();
		}
		if (token.value === ';' && token.kind === 'sign') { begins = true; if (!open.length) isProgram = false; }
	}
	return open;
}

/** The indentation of a new line after a word. next: what follows the caret on its line. */
function sqlLineAfter(places: SqlPlaces, prev: number, next: SqlToken | undefined): number {
	const { code, unit } = places, column = (index: number) => places.column(code[index].start);
	const blocks = sqlBlocksAt(places, prev), body = blocks.length ? places.indent(code[blocks.at(-1)!.at].start) + unit : 0;
	if (prev < 0 || places.is(prev, ';') || blocks.at(-1)?.at === prev) return body;
	const { open, first } = places.level(prev), base = places.base(prev), own = [...places.own(first, prev)], clauses = own.filter(at => sqlClauseWords.has(code[at].upper) && code[at].kind === 'word'), clause = clauses.at(-1);
	const start = clauses.length ? column(clauses[0]) : base, deeper = (clauses.length ? start : base) + unit, isNext = (set: ReadonlySet<string>) => next?.kind === 'word' && set.has(next.upper);
	/** The first word of the operand that ends at a word. */
	const operand = (index: number) => { let from = index; for (const at of [...own].reverse()) { if (at > index) continue; const { kind, upper } = code[at]; if (upper === ',' || kind === 'word' && (sqlClauseWords.has(upper) || sqlOpeningWords.has(upper) || ['AND', 'OR', 'NOT'].includes(upper))) break; from = at; } return column(from); };
	const condition = () => { const at = own.findLast(index => ['WHERE', 'HAVING', 'ON'].includes(code[index].upper)); return at === undefined ? undefined : at; };
	if (next && open >= 0 && next.value === ')' && next.kind === 'sign') return places.is(prev, ',') ? column(first) : deeper;
	if (isNext(sqlClauseWords)) {
		if (clause === undefined) return open >= 0 ? places.is(open - 1, 'AS') ? base : column(open) : base + unit;
		if (['UNION', 'INTERSECT', 'EXCEPT', 'MINUS'].includes(next!.upper)) return column(clauses.findLast(at => places.is(at, 'SELECT', 'VALUES')) ?? clause);
		return column(clause);
	}
	if (isNext(new Set(['AND', 'OR']))) {
		const between = own.findLast(at => places.is(at, 'BETWEEN', 'AND', 'OR')); if (next!.upper === 'AND' && between !== undefined && places.is(between, 'BETWEEN')) return base + unit;
		if (open >= 0 && !clauses.length) return column(first) + unit; const at = condition(); return at === undefined ? deeper : column(at) + code[at].value.length - next!.value.length;
	}
	if (isNext(sqlJoinWords)) return deeper;
	if (places.is(prev, ',')) {
		if (open >= 0 && clause === undefined) return column(first);
		const at = own.find(index => clause !== undefined && index > clause && !places.is(index, 'BY', 'DISTINCT', 'ALL', 'RECURSIVE', 'INTO')); return at === undefined ? deeper : column(at);
	}
	if (places.is(prev, 'AND', 'OR')) { const at = condition(); return at !== undefined && at + 1 < code.length ? column(at + 1) : open >= 0 ? column(first) : deeper; }
	if (places.is(prev, '(')) return next ? column(prev) : base + unit;
	if (code[prev].kind === 'sign' && sqlOperators.has(code[prev].value) && !(code[prev].value === '*' && (places.is(prev - 1, 'SELECT', '.', '(', ',')))) return operand(prev);
	if (next?.kind === 'sign' && sqlOperators.has(next.value)) return operand(prev) + unit;
	if (code[prev].kind === 'word' && sqlOpeningWords.has(code[prev].upper)) return base + unit;
	if (next && next.value !== ';') return base + unit;
	return open >= 0 && clause === undefined ? column(first) : Math.max(body, blocks.length ? 0 : 0);
}

/** What Enter does at a place, or nothing where the editor's own Enter is right. */
export function sqlEnter(text: string, at: number, options: SqlSmartOptions): SmartEdit | undefined {
	const { unit } = options, isMySql = options.dialect === 'mysql' || options.dialect === 'mariadb', tokens = smartSqlTokens(text, isMySql), places = new SqlPlaces(text, tokens, unit);
	const lineStart = text.lastIndexOf('\n', at - 1) + 1, found = text.indexOf('\n', at), lineEnd = found < 0 ? text.length : found, rest = text.slice(at, lineEnd); let past = at; while (text[past] === ' ' || text[past] === '\t') past++;
	const make = (end: number, before: string, after = ''): SmartEdit => ({ start: at, end, text: before + after, caret: at + before.length });
	const around = tokens.find(token => token.start < at && (at < token.end || token.open && at === token.end || token.kind === 'line' && at === token.end));
	if (around?.kind === 'line') {
		const prev = places.before(around.start), mark = around.value[0] === '#' ? '# ' : '-- ', isOwnLine = !text.slice(lineStart, around.start).trim();
		if (at < around.start + mark.trim().length || !rest.trim()) return isOwnLine ? undefined : make(past, `\n${smartBlanks(sqlLineAfter(places, prev, undefined))}`);
		if (isOwnLine) return make(past, `\n${smartBlanks(places.column(around.start))}${mark}`);
		// Behind code the caret stays before the new comment.
		const pad = `\n${smartBlanks(sqlLineAfter(places, prev, undefined))}`; return { start: at, end: past, text: pad + mark, caret: at + pad.length };
	}
	if (around?.kind === 'block') {
		if (at < around.start + 2) return undefined; const column = places.column(around.start);
		if (around.open) return options.closeComment === false ? undefined : make(past, `\n${smartBlanks(column + (around.value.startsWith('/**') ? 2 : 1))}`, `\n${smartBlanks(column + 1)}*/`);
		if (lineStart > around.start) return make(past, `\n${smartBlanks(places.indent(at))}`);
		return make(past, `\n${smartBlanks(column + around.value.length - around.value.slice(2).trimStart().length)}`);
	}
	if (around && (around.kind === 'string' || around.kind === 'name')) {
		if (around.open) return undefined; const quote = around.value[0], tail = text.slice(past, around.end);
		if (around.kind === 'string' && !isMySql && options.concatenate !== false) {
			// Two quotes in a string stand for one and stay together.
			if ((text.slice(around.start + 1, at).match(/'+$/u)?.[0].length ?? 0) % 2) return undefined;
			const pad = `${quote} ||\n${smartBlanks(places.column(around.start))}${quote}`; return make(at, pad);
		}
		return { start: at, end: around.end, text: `\n${quote === '"' && !isMySql ? smartBlanks(places.base(places.code.indexOf(around)) + unit) : ''}${tail}`, caret: at + 1 + (quote === '"' && !isMySql ? places.base(places.code.indexOf(around)) + unit : 0) };
	}
	if (!text.slice(lineStart, at).trim()) return undefined;
	const isSplit = around?.kind === 'word' || around?.kind === 'number', index = isSplit ? places.code.indexOf(around!) : places.before(at), next = isSplit ? undefined : places.code[index + 1]?.start < lineEnd ? places.code[index + 1] : undefined;
	if (index < 0) return undefined;
	if (isSplit) return make(at, `\n${smartBlanks(places.base(index) + unit)}`);
	const blocks = sqlBlocksAt(places, index), block = blocks.at(-1);
	if (block?.at === index && !next && options.closeBlock !== false && sqlBlocksAt(places, places.code.length - 1).length) {
		const base = places.indent(places.code[index].start), isUpper = places.code[index].value === places.code[index].upper; return make(past, `\n${smartBlanks(base + unit)}`, `\n${smartBlanks(base)}${isUpper ? block.close.toUpperCase() : block.close}`);
	}
	if (places.is(index, '(') && next?.value === ')' && next.kind === 'sign') {
		const base = places.base(index), isTable = places.is(places.level(index - 1).first, 'CREATE'); return make(past, `\n${smartBlanks(base + unit)}`, `\n${smartBlanks(isTable ? base : places.column(places.code[index].start))}`);
	}
	return make(past, `\n${smartBlanks(sqlLineAfter(places, index, next))}`);
}

/** The depth End gives an empty line: one level while the statement above goes on. */
export function sqlIndent(text: string, at: number, options: SqlSmartOptions): number {
	const isMySql = options.dialect === 'mysql' || options.dialect === 'mariadb', places = new SqlPlaces(text, smartSqlTokens(text, isMySql), options.unit), prev = places.before(at);
	if (prev < 0 || places.is(prev, ';')) return sqlLineAfter(places, prev, undefined); return places.base(prev) + options.unit;
}
// END ROCKETBRAIN SMART KEYS SQL
