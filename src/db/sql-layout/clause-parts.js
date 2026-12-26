'use strict';

const { childrenOf } = require('../syntax');
const { Align, GAPS, Wrap } = require('./engine');
const { cortege, inMode, isShortList } = require('./lists');
const { AS_WRITTEN } = require('./queries');
const { isSpaced } = require('./definitions-blanks');
const { signOf } = require('./definitions-signs');

// What most definitions consist of behind their first words: clauses, each with the words that it begins with. The first word stands one step to the right of the statement and everything behind it one
// step further, wherever the text has a break. A table says with which words the clauses of a statement begin, so that a new statement needs no rule of its own.

/**
 * A table: the heads of the clauses with a blank between them. Words of one head are joined with _ (ON_DELETE) or with + where they stay on one line (IF+EXISTS); a _ in a word is written ~. A head that begins with - is no
 * clause: it stands alone, and what follows it does not belong to it. more: { head: { in, list, rule } }: in is the table of the clauses in this one, list the way its
 * parentheses are laid out (see listOf), props those of the block of the clause, isDeep: it stands one step further, isFlat: what follows stands where its first word does, isShort: it ends at the next comma, opens: the word behind it begins a block of its own, size: the number of the words behind it that belong to it, isLast: nothing behind it is a head, isMoved: it begins the next line if it does not fit into this one, setting: the one that puts it into a line of its own, indentBy: the one that keeps its indent, hasFirst: the
 * head behind it is none, rule: a function that lays out the head itself and gives back the block for what follows. '' in more is for the parentheses that stand before every clause.
 */
function table(heads, more = {}) {
  const found = new Map(), add = (head, props) => {
    const isAlone = head[0] === '-', words = (isAlone ? head.slice(1) : head).split(/[_+]/u).map(word => word.replaceAll('~', '_')), entry = { words, isAlone, isGlued: head.includes('+'), ...props }; if (!found.has(words[0])) found.set(words[0], []);
    const own = found.get(words[0]); if (props) own.unshift(entry); else own.push(entry); own.sort((a, b) => b.words.length - a.words.length);
  };
  for (const head of heads.split(' ')) if (head) add(head); for (const head in more) if (head) add(head, more[head]); found.list = more['']?.list; return found;
}
/** The clause that begins with the next token. */
function headOf(at, given) { const { leaf } = at; if (leaf?.token.kind !== 'word') return undefined; return given.get(leaf.token.upper)?.find(({ words }) => words.every((word, index) => !index || at.next(index, word))); }

/** The elements of the parenthesis that comes next: { open, close, items: [{ start, end }] }, places in the text. */
function elementsOf(at) {
  const { leaves, end } = at; let index = at.at; while (index < end && leaves[index].text !== '(') index++; const open = leaves[index], items = []; let depth = 0, from, last;
  for (; index < end; index++) {
    const { text, isComment, token, start, end: to } = leaves[index]; if (isComment) continue; const isSign = token.kind === 'symbol'; if (isSign && text === ')' && --depth === 0) { if (from !== undefined) items.push({ start: from, end: last }); return { open, close: leaves[index], items }; }
    if (isSign && text === ',' && depth === 1) { if (from !== undefined) items.push({ start: from, end: last }); from = undefined; } else if (depth) { from ??= start; last = to; } if (isSign && text === '(') depth++;
  }
  return undefined;
}
/** The options of MySQL whose value the original does not look at. */
const UNREAD = new Set(['ENGINE', 'COMMENT', 'DEFINER', 'HOST', 'USER', 'PASSWORD', 'PORT', 'DATABASE', 'SOCKET', 'OWNER']);
/** Whether the names before the next word belong to a routine: DROP FUNCTION f, s.g. */
function isRoutine(at) {
  const { leaves } = at; for (let index = at.at - 1; index > Math.max(0, at.at - 200); index--) { const { token, text, isComment } = leaves[index]; if (isComment || text === '.' || text === ',') continue; if (token.kind === 'symbol' && text !== ')' && text !== '(') return false; if (ROUTINES.has(token.upper)) return index < at.at - 1; }
  return false;
}

/** Words that stay on the line of the one before them: DROP CONSTRAINT, IF EXISTS. */
const GLUED = { EXISTS: new Set(['IF']), CONSTRAINT: new Set(['DROP', 'ALTER', 'ENABLE', 'DISABLE', 'MODIFY']), TRIGGER: new Set(['ENABLE', 'DISABLE']) };
const SIZED = /^(?:VARCHAR|CHAR|CHARACTER|VARYING|DECIMAL|NUMERIC|VARBINARY|BINARY|FLOAT|TIMESTAMP|TIME)$/u;
/** What a file and a user of SQL Server have: the blank behind the sign stays as it is written there. */
const OF_FILES = new Set(['NAME', 'FILENAME', 'SIZE', 'MAXSIZE', 'FILEGROWTH', 'DEFAULT_SCHEMA', 'DEFAULT_DATABASE', 'DEFAULT_LANGUAGE', 'LOGIN']);
/** Words with a list behind them that are no names of functions: VALUES LESS THAN (1). */
const LEADING = new Set(['THAN', 'IN', 'INTO', 'TO', 'FROM', 'KEY', 'PARAMETERS', 'LOCATION', 'USING', 'VALUES', 'WITH', 'AS', 'OPTIONS', 'PARTITIONS', 'LOB', 'FILE', 'LOCAL', 'EXTERNAL', 'DATA', 'ROWID', 'CAST', 'SYSTEM_TIME', 'STORAGE']);
/** The same in SQL Server: WITH (ONLINE = ON (WAIT_AT_LOW_PRIORITY (…))). */
const OF_SERVER = new Set(['ON', 'WAIT_AT_LOW_PRIORITY', 'FORMAT_OPTIONS', 'TCP', 'DATABASE_MIRRORING', 'ACTION']);
/** Statements of SQL Server with a blank before a text behind a sign. */
const BLANK = /^(?:CREATE (?:EXTERNAL|ROUTE|EVENT|AVAILABILITY|SERVER)|ALTER LOGIN)$/u;
/** Its options that keep the blank before a number. */
const COUNTED = new Set(['BUCKET_COUNT', 'CELLS_PER_OBJECT', 'GRIDS']);
/** Behind WITH and behind the sign of an operator the parenthesis stays as it is written. */
const AS_NAMED = new Set(['TABLESPACE', 'OPERATOR']);
/** What has a blank behind SET. */
const SET_APART = new Set(['INDEX', 'VIEW', 'MATERIALIZED']);
const ROUTINES = new Set(['FUNCTION', 'PROCEDURE', 'ROUTINE', 'AGGREGATE']);
/** The gap of the next word of an option. Behind = a name and a text stay where they are written, and so does everything in PostgreSQL; the elements of SQL Server in parentheses, too. */
function gapOf(at, isEnclosed) {
  const { leaves, dialect, leaf } = at, before = leaves[at.at - 1]; if (!leaf || !before || before.isComment || before.text === ',' && isSpaced(at)) return before?.text === ',' ? GAPS.CLOSE : undefined; if (before.text === ',' && before.token.kind === 'symbol') return AS_WRITTEN; if (leaf.token.kind === 'symbol' && (leaf.text === ',' || leaf.text === ')') || before.token.kind === 'symbol' && before.text === '(') return AS_WRITTEN;
  // 16k is one size.
  if (before.token.kind === 'number' && (!leaf.blanks && /^[KMGTPE]$/iu.test(leaf.text) || leaf.text === '(')) return AS_WRITTEN;
  const word = leaf.token.kind === 'word' ? leaf.token.upper : undefined; if (word && GLUED[word]?.has(before.token.upper) && !(word === 'EXISTS' && dialect === 'mariadb')) return GAPS.ONE; if (leaf.text === '(' && dialect === 'postgresql' && before.token.kind !== 'symbol' && isRoutine(at)) return AS_WRITTEN; if (leaf.text === '(' && leaf.token.kind === 'symbol') { if (dialect === 'postgresql') { if ((before.token.upper === 'WITH' || before.token.kind === 'symbol') && AS_NAMED.has(leaves[1].token?.upper)) return AS_WRITTEN; if (before.token.upper === 'RESET' || before.token.upper === 'SET' && (SET_APART.has(leaves[1].token?.upper) || ['ALTER', 'COLUMN'].includes(leaves[at.at - 3]?.token?.upper))) return GAPS.CLOSE; } if (before.token.upper === 'SET' || dialect === 'postgresql' && before.text === ')' && !isEnclosed) return AS_WRITTEN; if (dialect !== 'sqlserver' && before.token.upper === 'SYSTEM_TIME' && leaves[at.at - 3]?.token?.upper === 'PERIOD') return AS_WRITTEN; if (LEADING.has(before.token.upper) || dialect === 'sqlserver' && OF_SERVER.has(before.token.upper)) return GAPS.CLOSE; } if (dialect === 'hsqldb' && leaf.text === '(' && SIZED.test(before.token.upper)) return GAPS.NONE; if (isEnclosed && leaf.text === '(' && !leaf.blanks && !leaf.lines && word === undefined && before.token.kind === 'word') return GAPS.TIGHT; if (dialect === 'sqlserver' && leaf.text === '%') return AS_WRITTEN; if ((dialect === 'postgresql' || dialect === 'sqlite') && (leaf.text === '=' || before.text === '=')) return signOf(at); if (before.text !== '=') return undefined; const key = leaves[at.at - 2]?.token?.upper; if (dialect === 'sqlserver' && COUNTED.has(key)) return AS_WRITTEN; if (dialect === 'sqlserver' && BLANK.test(`${leaves[0].token?.upper} ${leaves[1].token?.upper}`)) return undefined; if (dialect === 'sqlserver' && OF_FILES.has(key) && word !== 'UNLIMITED') return key.startsWith('DEFAULT_') && key !== 'DEFAULT_SCHEMA' && leaves[4]?.token?.upper !== 'WINDOWS' ? undefined : AS_WRITTEN;
  return (dialect === 'mysql' || dialect === 'mariadb' ? UNREAD.has(key) && !(key === 'ENGINE' && leaves[1].token?.upper === 'TABLESPACE') : leaf.token.kind === 'string' || leaf.token.kind === 'name' || leaf.token.upper === 'N') ? AS_WRITTEN : undefined;
}
/** A part of a node. A short expression never gets a break that the text does not have. */
function partOf(at, kid, into, props) { if (EXPRESSIONS.has(kid.kind) && isShortList(at, kid.start, kid.end)) return inMode(at, 'glued', undefined, () => at.node(kid, into, props)); return at.node(kid, into, props); }
const EXPRESSIONS = new Set(['binary', 'call', 'paren', 'in', 'like', 'cast', 'between', 'tuple']);
/** The parts of a node one after the other, each at the place where the words come to it. */
function partsOf(node) {
  const kids = childrenOf(node).filter(kid => kid.kind !== 'unknown'); let next = 0;
  return { of(at, end) { const { leaf } = at; if (!leaf) return undefined; if (next && kids[next - 1].start >= leaf.start) next = 0; while (next < kids.length && kids[next].start < leaf.start) next++; const kid = kids[next]; return kid?.start === leaf.start && kid.end <= end && kid.end > kid.start ? kid : undefined; } };
}
/** The words up to a place, with the parts of a node between them. */
function wordsOf(at, parts, into, end, props, isEnclosed = false) {
  while (!at.isOver && !at.has(end)) { const kid = parts.of(at, end), own = into.kids.length ? props : undefined, gap = gapOf(at, isEnclosed); if (kid) partOf(at, kid, into, gap ? { ...own, gap } : own); else at.take(into, { ...own, gap }); }
}
/**
 * A parenthesis with a list. how: 'flat': its words stand where those of the clause do; 'parts': the same, but the words of an element further to the right than its first one; 'under': the elements
 * stand below each other behind the parenthesis, which a setting puts right behind the name of a table, 'under parts': their words further to the right, 'aligned parts': below the first one, whose place is that of 'parts', 'inside': all of them one step to the right of the line that the parenthesis opens in, 'options': those of a sequence. parts: of the node, see partsOf.
 */
function listOf(at, parts, into, how = 'flat', props = { indent: at.step }) {
  const found = elementsOf(at); if (how === 'under parts' && ['SET', 'RESET', 'INTO'].includes(at.leaves[at.at - 1].token?.upper)) how = 'aligned parts'; if (how === 'flat' && at.dialect === 'oracle' && found && (at.leaves[at.at - 1].token?.upper === 'VALUES' || found.items.every(({ start, end }) => { const leaf = at.leaves[at.indexOf(start)]; return leaf.end === end && leaf.token.kind !== 'number' && leaf.token.kind !== 'string'; }))) how = 'under';
  const last = into.kids.at(-1), isGlued = !at.style.CORTEGE_SPACE_BEFORE_L_PAREN && last && !last.isLeaf, gap = gapOf(at) ?? (how.startsWith('under') ? isGlued ? GAPS.SHUT : GAPS.CLOSE : undefined); if (gap) props = { ...props, gap }; if (!found) { at.take(into, props); return; } const { close, items } = found, isApart = how.endsWith('parts'), align = how === 'aligned parts' ? new Align({ isBase: true }) : undefined;
  if (how === 'options') { if (['derby', 'hsqldb'].includes(at.dialect)) at.spaced = { from: at.at, to: at.indexOf(close.start) }; at.take(into, props); clauses(at, undefined, into, SEQUENCE, { end: close.start, parts, indent: props.indent ?? 0 }); at.take(into, { ...props, gap: AS_WRITTEN }); return; }
  if (how.startsWith('under')) {
    // The blank before the length behind the column of a key, name (20), stays as it is.
    cortege(at, at.open(into, props), items, undefined, { each: (item, own) => { if (!isApart) own.set({ isAnchor: true }); own.goesOn = isApart; const kid = parts.of(at, item.end); if (kid) { partOf(at, kid, own); if (kid.kind === 'column' && at.sign('(')) at.take(own, { gap: AS_WRITTEN }); if (at.is('COLLATE')) { const how = at.open(own); how.goesOn = true; at.take(how); at.take(how); } } wordsOf(at, parts, own, item.end, isApart || !own.align ? undefined : { align: own.align }, true); } }); return;
  }
  const upTo = (own, place) => { while (!at.isOver && !at.has(place)) at.take(own, { indent: at.step, gap: gapOf(at, true) }); };
  if (how === 'inside') { const own = at.open(into, props); at.take(own); upTo(own, close.start); at.take(own, { indent: at.step, gap: gapOf(at, true) }); return; } at.take(into, props); for (const item of items) { upTo(into, item.start); const own = isApart ? at.open(into, { indent: at.step, gap: gapOf(at, true), ...(align ? { align, isAnchor: item === items[0] } : undefined) }) : into; if (isApart) own.goesOn = true; wordsOf(at, parts, own, item.end, { indent: at.step }, true); } upTo(into, close.start); at.take(into, { indent: at.step, gap: gapOf(at, true) });
}

/**
 * The clauses of a node up to `end`, a place of the text. outer: the tables around this one, whose clauses end it. indent: of each clause. What stands before the first clause goes to the block itself.
 */
function clauses(at, node, box, given, { end = node.end, outer = [], indent = at.step, parts = partsOf(node), list: usual = given.list } = {}) {
  let own, list = usual, isShort = false, isPassed = false, isLast = false, isFlat = false, left = Infinity;
  while (at.leaf && !at.has(end)) {
    if (left-- <= 0) { own = undefined; left = Infinity; } const found = isPassed || isLast ? undefined : headOf(at, given); if (!found && !isPassed && outer.some(other => headOf(at, other))) return; isPassed = false;
    if (found) {
      const { words, isAlone, isGlued, in: inner, rule, props: more } = found; list = found.list ?? usual; ({ isShort, isLast, isFlat, size: left = Infinity } = found); if (rule) { own = rule(at, node, box, { indent, parts, end }); continue; } own = isAlone ? undefined : at.open(box, { gap: [',', '('].includes(at.leaves[at.at - 1]?.text) ? gapOf(at) : undefined, indent: box.kids.length && at.style[found.indentBy] !== false ? found.isDeep ? indent * 2 : indent : 0, ...(found.setting && at.style[found.setting] ? { gap: GAPS.LINE } : undefined), ...(found.isMoved ? { wrap: new Wrap('needed', { first: true }) } : undefined), ...more }); const into = own ?? box; if (own) own.goesOn = true;
      words.forEach((_, index) => at.take(into, { ...(index && isGlued ? { gap: GAPS.ONE } : undefined), ...(isAlone && into.kids.length ? { indent } : undefined) })); if (inner) { clauses(at, node, own, inner, { end, outer: [given, ...outer], parts }); own = undefined; } else if (found.opens && at.leaf && !at.has(end)) { own = at.open(box, { indent }); own.goesOn = true; at.take(own); } isPassed = found.hasFirst; continue;
    }
    if (isShort && at.sign(',')) { at.take(own ?? box, { gap: gapOf(at) }); own = undefined; continue; } const into = own ?? box, props = into.kids.length ? { indent: own ? isFlat ? 0 : at.step : indent } : undefined, kid = parts.of(at, end), gap = kid && gapOf(at); if (kid) partOf(at, kid, into, gap ? { ...props, gap } : props); else if (at.sign('(')) listOf(at, parts, into, list, props); else at.take(into, { ...props, gap: gapOf(at) });
  }
}

/** The clauses of a sequence, also of one that a column has for itself: GENERATED ALWAYS AS IDENTITY (START WITH 1). */
const SEQUENCE = table('AS START INCREMENT MINVALUE MAXVALUE CACHE NO NO_MINVALUE NO_MAXVALUE NO_CYCLE NO_CACHE OWNED RESTART OWNER RENAME SET COMMENT ENGINE -CYCLE -NOCYCLE -NOCACHE -ORDER -NOORDER -NOMAXVALUE -NOMINVALUE -KEEP -NOKEEP -SCALE -NOSCALE -SESSION -GLOBAL -IF');

/** PostgreSQL reads what follows the first change of a sequence as a part of it. */
const CHANGED = table('SET OWNER RENAME -IF', Object.fromEntries('AS START INCREMENT MINVALUE MAXVALUE CACHE CYCLE NO OWNED RESTART'.split(' ').map(word => [word, { in: SEQUENCE }])));

module.exports = { CHANGED, SEQUENCE, clauses, elementsOf, gapOf, listOf, partOf, partsOf, table, wordsOf };
