'use strict';

const { childrenOf } = require('../syntax');
const { Block, GAPS, Leaf, prepare } = require('./engine');
const KNOWN = require('./words-known');

// Makes the tree of blocks of one statement. A rule (see rules.js) gets the node of the reader, the block that stands for it, and the cursor, which hands out the leaves of the statement one
// after the other. What a rule does not take is added behind it as it comes, so no rule can lose a word.

const NO_BLANK_BEFORE = new Set([',', ')', ']', '}', ';', '.', '..']), NO_BLANK_AFTER = new Set(['(', '[', '{', '.', '..']);
/** The words behind the % of x%TYPE. */
const ATTRIBUTES = new Set(['TYPE', 'ROWTYPE', 'FOUND', 'NOTFOUND', 'ISOPEN', 'ROWCOUNT', 'BULK_ROWCOUNT', 'BULK_EXCEPTIONS', 'CHARSET']);
/** Whether a + or - stands before a number and not between two of them. */
const isSignOf = (left, before) => (left.text === '-' || left.text === '+') && left.token.kind === 'symbol' && before?.token?.kind === 'symbol' && before.text !== ')' && before.text !== ']';
/** The @'localhost' behind the name of a user. */
const isHost = (left, right) => right.text[0] === '@' && !right.blanks && !right.lines && (left.token.kind === 'name' || left.token.kind === 'string' || left.token.kind === 'word');
/** The parenthesis directly behind a name that is no word of SQL: a call in a part that the reader does not look into. */
const isCall = (left, right) => right.text === '(' && !right.blanks && !right.lines && right.token.kind === 'symbol' && (left.token.kind === 'word' && !SPACED.has(left.token.upper) || left.token.kind === 'name');
/** The words with a blank before a parenthesis, also where there is none in the text. */
const SPACED = new Set('KEY INDEX UNIQUE CHECK USING IN EXISTS ON BY AND OR NOT WHERE AS SET TABLE INTO RETURNS WITH PARTITION SUBPARTITION THAN VALUE SELECT FROM WHEN THEN ELSE CASE IF ELSEIF ELSIF WHILE UNTIL RETURN RETURNING OUTPUT ALL ANY SOME UNION INTERSECT EXCEPT MINUS IS LIKE BETWEEN HAVING LIMIT OFFSET FETCH HASH LIST RANGE COLUMNS INCLUDE STORING STORAGE ADD MODIFY DROP COLUMN ALTER GRANT REVOKE SELECT INSERT UPDATE DELETE REFERENCES GENERATED ALWAYS IDENTITY DEFAULT PRIMARY FOREIGN FOR IN OUT INOUT EXEC EXECUTE CALL EXPLAIN DESCRIBE DESC PERFORM TOP OVER FILTER WITHIN GROUP ORDER ENUM ROW CHAR CURSOR OPERATOR AGAINST FREETEXT CONTAINS ROLLUP INTERVAL'.split(' '));
/** What the reader takes for two words, but is one: 64K, garden.plant@link, object::dbo, :"OLD". */
const isOne = (left, right, dialect) => !right.blanks && !right.lines && (left.token.kind === 'number' && right.token.kind === 'word' && dialect !== 'sqlserver' && !right.isApart && !KNOWN.has(right.token.upper) || left.text === '@' || right.text === '@' || left.text === '::' || right.text === '::' || left.text === ':' && right.token.quoted === true);
/** Behind a comment, where something else than a comment would stay on the line: isForced, a break there moves it one step to the right. */
const AFTER_NOTE = { ...GAPS.SPACE, isForced: true };
/** What stands between two leaves of which no rule says anything: blank lines of the text fall away there. */
function between(left, right, next, before, dialect) {
  if (left.isComment || right.isComment) return GAPS.SPACE; if (isCall(left, right) && next?.text !== '+' && (before?.token?.upper !== 'PRAGMA' || dialect === 'sqlite')) return GAPS.NONE; if (right.text === '%' && ATTRIBUTES.has(next?.token?.upper) || left.text === '%' && ATTRIBUTES.has(right.token.upper)) return GAPS.NONE; if (right.text === '..' || left.text === '..' || (right.text === '[' && right.token.kind === 'symbol' || right.text.startsWith(':') && right.text !== ':=' && left.token.kind !== 'symbol' || left.text === ':') && !right.blanks && !right.lines) return GAPS.ASIS; if (isSignOf(left, before) || isHost(left, right) || isOne(left, right, dialect)) return GAPS.ASIS; if (right.token.kind === 'symbol' && NO_BLANK_BEFORE.has(right.text) || left.token.kind === 'symbol' && NO_BLANK_AFTER.has(left.text)) return GAPS.SHUT;
  return left.text === ',' ? GAPS.SPACE : GAPS.CLOSE;
}

/** The place of the last line break before a place, -1 where there is none. The statements are asked for one after the other, so a long line with many of them is not gone through again and again. */
function lineBefore(script, place) {
  const { text, passed } = script; let at = place - 1; if (passed && passed.place <= place) { while (at >= passed.place && text.charCodeAt(at) !== 10) at--; if (at < passed.place) at = passed.line; } else at = text.lastIndexOf('\n', at); script.passed = { place, line: at }; return at;
}
/**
 * The leaves of a part of the text: its tokens and the comments between them. A text in quotes that `opened` names (the body of a routine of PostgreSQL) is given as its opening sign, the leaves in it
 * and its closing sign.
 */
function leavesOf(script, from, to, comments, opened = new Map(), first = script.tokens[from]?.start) {
  const { text } = script, leaves = []; let last = first, comment = 0;
  const add = (start, end, props) => {
    const own = text.slice(start, end), line = own.lastIndexOf('\n'); let lines = 0; for (let at = last; at < start; at++) if (text.charCodeAt(at) === 10) lines++;
    leaves.push(new Leaf({ start, end, text: own, size: own.length, isOpen: line >= 0, last: line >= 0 ? own.length - line - 1 : undefined, lines, blanks: start - last, inset: lines || !leaves.length ? start - lineBefore(script, start) - 1 : 0, ...props })); last = end;
  };
  const upTo = place => { for (; comment < comments.length && comments[comment].start < place; comment++) { const { start, end } = comments[comment]; if (start >= last) add(start, end, { isComment: true, isLine: !text.startsWith('/*', start) && !text.startsWith('*/', start) && !comments[comment].isDirective, isFirst: (start === 0 || text[start - 1] === '\n') && !isVersion(text.slice(start, end)) }); } };
  const token = item => {
    upTo(item.start); const inner = opened.get(item); if (!inner) { add(item.start, item.end, { token: item }); return; }
    const [open, close] = item.inside; add(item.start, open, { token: { kind: 'quote', value: text.slice(item.start, open), upper: '' } }); for (const below of inner) token(below); upTo(close); add(close, item.end, { token: { kind: 'quote', value: text.slice(close, item.end), upper: '' } });
  };
  for (let at = from; at < to; at++) token(script.tokens[at]); return leaves;
}

/** One of the signs around what only some servers read: /*!50003 … and its end. They are words of the statement and no comments. */
/** Words that end a comment for a version of MySQL with a blank, IF NOT EXISTS*\/, where something follows it. */
const GUARDED = /^(?:exists|ignore|replace|sql_\w+|disk|memory|null|dynamic|fixed|create)$/iu;
const isVersion = text => text === '*/' || text.startsWith('/*!') && !text.endsWith('*/');

const CHANGES = new Set(['query', 'insert', 'update', 'delete', 'merge']);
/** The rule for a kind that has none: its parts one after the other, each with its own rule. */
function plainly(node, box, at, end = node.end) {
  box.goesOn = true; for (const kid of childrenOf(node)) if (at.leaf && kid.start >= at.leaf.start && kid.end <= end) { at.until(box, kid); const props = box.kids.length ? { indent: at.step } : undefined; if (CHANGES.has(kid.kind) && kid !== node.query?.body) at.comments(box), at.inner(at, kid, box.add(new Block(props))); else at.node(kid, box, props); }
}

/** The place in the leaves of a statement where the rules are. Every method that adds something first adds the comments that stand before it to the same block. */
class Cursor {
  constructor(leaves, context) { this.leaves = leaves; this.at = 0; this.end = leaves.length; Object.assign(this, context); }
  /** The next token, undefined at the end of the node. */
  get leaf() { let { at } = this; while (at < this.end && this.leaves[at].isComment) at++; return at < this.end ? this.leaves[at] : undefined; }
  /** The token behind the next one, or further on. */
  after(count = 1) { for (let { at } = this; at < this.end; at++) if (!this.leaves[at].isComment && count-- === 0) return this.leaves[at]; return undefined; }
  is(...words) { const { leaf } = this; return leaf !== undefined && leaf.token.kind === 'word' && words.includes(leaf.token.upper); }
  next(count, ...words) { const leaf = this.after(count); return leaf !== undefined && leaf.token.kind === 'word' && words.includes(leaf.token.upper); }
  sign(value) { const { leaf } = this; return leaf !== undefined && leaf.token.kind === 'symbol' && leaf.text === value; }
  get isOver() { return this.leaf === undefined; }
  /** The number of the first leaf that does not start before a place of the text. */
  indexOf(place) { let low = 0, high = this.leaves.length; while (low < high) { const middle = low + high >> 1; if (this.leaves[middle].start < place) low = middle + 1; else high = middle; } return low; }
  /** Whether the next token starts at a place of the text or behind it. */
  has(place) { const { leaf } = this; return leaf === undefined || leaf.start >= place; }

  /** A new block in a block, behind the comments that stand here. */
  open(into, props) { this.comments(into); return into.add(new Block(props)); }
  /** The comments that stand here. Where nothing else is said of them they go to the right like a token there, or stand below the clauses of a query, and several of them are a block of their own, so the second one stays left when the first one stands behind a word. group: of this block. */
  comments(into, props, group) {
    const { leaves, at } = this; while (this.at < this.end && leaves[this.at].isComment) this.at++; if (this.at === at) return; const own = props ?? (into.clauses?.align ? { align: into.clauses.align } : into.clauses && !this.style.QUERY_SECTION_1ST_WORD_ALIGN ? { isFar: true } : into.kids.length ? { indent: this.step } : undefined); let to = into;
    if (this.at - at > 1 && (group || !props) && !leaves.slice(at, this.at).some(leaf => isVersion(leaf.text))) { leaves[at].isLoose = true; if (group || own && (leaves[at].lines || !props && !into.clauses?.align)) to = into.add(new Block({ ...own, ...group })); } for (let index = at; index < this.at; index++) to.add(leaves[index], to === into ? own : undefined);
  }
  /** The next token. Where nothing else is said of it, it goes to the right if a line of the text begins with it and it is not the first one of its block. */
  take(into, props) {
    this.comments(into); if (this.at >= this.end) return undefined; const leaf = this.leaves[this.at++]; if (leaf.text === ';' && leaf.token.kind === 'symbol' && !props?.gap?.lines) return into.add(leaf, { gap: GAPS.TIGHT });
    return into.add(leaf, props?.indent === undefined && into.goesOn && into.kids.length ? { ...props, indent: this.step } : props);
  }
  /** The words that a clause begins with, up to a place of the text: one blank between them. */
  words(into, place) { this.take(into); while (this.at < this.end && this.leaves[this.at].isComment && !this.leaves[this.at].lines && !this.leaves[this.at].isLine) into.add(this.leaves[this.at++]); this.until(into, place, { gap: GAPS.ONE }); }
  /** The next token if it is one of these words. */
  word(into, words, props) { return this.is(...[words].flat()) ? this.take(into, props) : undefined; }
  signOf(into, value, props) { return this.sign(value) ? this.take(into, props) : undefined; }
  /** The tokens up to a place of the text, or up to a node. props: of each of them. sign: also ends before this one. */
  until(into, place, props, sign) { const to = typeof place === 'number' ? place : place?.start ?? Infinity; while (!this.isOver && !this.has(to) && !(sign && this.sign(sign))) this.take(into, props); }
  /** Like until, but the parts of a node that stand there get their own rules. */
  along(into, node, place, sign) {
    const to = typeof place === 'number' ? place : place?.start ?? Infinity; for (const kid of childrenOf(node)) { if (kid.start >= to || this.isOver) break; if (kid.start < this.leaf.start || kid.end > to) continue; this.until(into, kid, undefined, sign); if (sign && this.sign(sign)) return; this.node(kid, into, into.goesOn && into.kids.length ? { indent: this.step } : undefined); }
    this.until(into, place, undefined, sign);
  }
  /** Everything that is left of the node. */
  rest(into, props) { while (!this.isOver) this.take(into, props); }
  /** The block of a node, made by the rule of its kind, or by another one. */
  node(node, into, props, rule = this.rules[node.kind] ?? plainly) {
    this.until(into, node.start); if (this.leaf && this.leaf.start >= node.end) return undefined; this.comments(into); const { end } = this, box = new Block(props); this.end = Math.min(end, Math.max(this.at, this.indexOf(node.end)));
    if (this.end > this.at) { rule(node, box, this); this.rest(box); this.comments(box); } this.end = end; into.add(box); return box;
  }
  /** Whether the text has a line break between two places. */
  breaksIn(from, to) { if (!this.style.keepsBreaks) return false; return to > from && this.text.slice(from, to).includes('\n'); }
  /** Whether a text or a comment between two places has several lines. */
  opens(from, to) { this.openLeaves ??= this.leaves.filter(leaf => leaf.isOpen); return this.openLeaves.some(leaf => leaf.start >= from && leaf.start < to); }
}

const LETTERS = new Set(['s', 'd', 'f', 'i', '%']);
/** Signs that the dialect does not have, and those of operators. A minus, plus or ~ may begin the next value: a=-1. */
const FOREIGN_SIGN = /^[\\`#$]$/u, OF_OPERATOR = /^[-+*/%&|^<>=!~]+$/u, NO_VALUE = /^[*/%&|^<>=]+$/u;
/** Whether two signs that touch each other may be one for the server or for its client, although the reader does not know that one: *=, =*, //, \x, and ?- of PostgreSQL, which is also a parameter and a minus. */
function isPair(left, right, dialect) {
  const own = left.token, next = right.token; if (!own || !next || own.kind !== 'symbol' && next.kind !== 'symbol') return false; if (dialect === 'postgresql') return left.text === '?' && /^(?:[-#]|\|\|$)/u.test(right.text) || (left.text[0] === '-' || left.text === '||') && left.isPart === true;
  return own.kind === 'symbol' && (FOREIGN_SIGN.test(left.text) || next.kind === 'symbol' && OF_OPERATOR.test(left.text) && NO_VALUE.test(right.text)) || next.kind === 'symbol' && FOREIGN_SIGN.test(right.text);
}
/** The places before which a blank would part what is one for another program: &name and &&name of SQL*Plus, %s and %(name)s of drivers, <%= and %> of a template. */
function joinedOf(leaves, dialect) {
  const places = new Set(), touches = at => leaves[at]?.start === leaves[at - 1]?.end;
  leaves.forEach((leaf, at) => {
    const { text } = leaf; if (!touches(at + 1)) return; if (isPair(leaf, leaves[at + 1], dialect) && !(dialect === 'oracle' && /^&&?$/u.test(leaves[at + 1].text) && leaves[at + 2]?.token?.kind === 'word')) { places.add(at + 1); if (text === '?') leaves[at + 1].isPart = true; return; } if (dialect === 'oracle' && (text === '&' || text === '&&')) { places.add(at + 1); if (touches(at + 2) && leaves[at + 2].text[0] === '.') places.add(at + 2); if (at && touches(at) && leaves[at - 1].token?.kind === 'word') places.add(at); }
    if (text === '<' && (leaves[at + 1].text === '%=' || leaves[at + 1].text === '%' && !touches(at + 2))) { places.add(at + 1); return; } if (text === '%' && leaves[at + 1].text === '>') { places.add(at + 1); return; }
    if (!/^[=<>!]*%$/u.test(text) || text === '%' && at && touches(at) && leaves[at - 1].token?.kind === 'word') return;
    if (LETTERS.has(leaves[at + 1].text)) places.add(at + 1); else if (leaves[at + 1].text === '(' && leaves[at + 3]?.text === ')' && LETTERS.has(leaves[at + 4]?.text) && [2, 3, 4].every(step => touches(at + step))) for (const step of [1, 2, 3, 4]) places.add(at + step);
  });
  return places;
}

/** The leaves of the finished tree with their gaps, or undefined where a leaf is missing or stands in another place: then a rule is wrong and the statement stays as it is. */
function finish(root, leaves, { keepsBreaks = true, keepsFirstColumn = true } = {}, dialect) {
  const found = prepare(root); if (found.length !== leaves.length) return undefined; const joined = joinedOf(leaves, dialect);
  for (let at = 0; at < found.length; at++) {
    const leaf = found[at], before = found[at - 1]; if (leaf !== leaves[at]) return undefined; if (!at) { leaf.gap = GAPS.NONE; continue; }
    let own; for (const block of leaf.own) if (block.gap) { own = block.gap; break; } const isUsual = own === undefined; own ??= between(before, leaf, found[at + 1], found[at - 2], dialect);
    // Blank lines stay before a clause and an element, but not between other words, nor where a list in parentheses says so itself.
    if (isUsual && own.blank === 0 && own.keep && !own.lines && leaf.own.some(({ wrap }) => wrap)) own = own === GAPS.SHUT ? GAPS.TIGHT : own === GAPS.CLOSE ? GAPS.SPACE : own;
    if (joined.has(at)) own = GAPS.NONE;
    // A program in Java.
    if (leaf.token?.quote === '') { own = GAPS.ASIS; leaf.isPinned = leaf.isInset = true; }
    // A comment that touches a word stays there.
    const isTouched = (leaf.isComment || before.isComment) && leaf.start === before.end && !leaf.isApart; if (isTouched) own = leaf.text === '*/' && GUARDED.test(before.text) && !leaf.isTight && found[at + 1] && found[at + 1].text !== ',' ? GAPS.SPACE : GAPS.NONE;
    if ((!keepsBreaks || leaf.isGlued) && own.keep && !own.isKept && !leaf.isComment && !own.lines) own = { ...own, keep: false, needed: keepsBreaks ? 1 : Math.min(leaf.lines, own.blank + 1) }; if (before.isLine && !own.lines) own = { ...own, lines: 1, keep: true, blank: 2, isForced: true }; else if (before.isComment && !own.lines && !isTouched && !isVersion(before.text)) own = AFTER_NOTE;
    if (leaf.isLine && own.max === 0 && !own.lines && !isTouched) own = { ...own, min: 1, max: 1 }; if (leaf.isLine && !leaf.lines && found[at + 1]?.isComment && (before.text === '.' || before.text === '(' && before.gap.max === 0)) own = GAPS.NONE; if (leaf.maxLines !== undefined && own.blank === 2) own = { ...own, blank: leaf.maxLines }; leaf.gap = own; leaf.isForced = own.isForced === true && !leaf.isComment && leaf.text !== ')' && !leaf.own.some(({ wrap }) => wrap?.type === 'always'); if (leaf.isComment && leaf.isFirst && !leaf.isLoose && keepsFirstColumn) leaf.isPinned = true;
  }
  return found;
}

module.exports = { Cursor, isVersion, between, finish, leavesOf, plainly };
