'use strict';

const { Align, Column, GAPS, gap } = require('./engine');
const { areShort, clause, commaList, commaPlace, cortege, elements, inMode, isBelow, openingOf, wrapBy, wrapOf } = require('./lists');
const { isBrief, mayShare } = require('./subqueries');
const { choiceOf } = require('./queries');

// What several statements consist of: a clause that goes on to the right, the names and the assignments of a change, and the end of a statement that nobody understands.

/** Around the = of SET a blank is not added, but only one stays. */
const EQUALS = gap(0, 1);
/** The words that begin a line where the dialect does not expect them. What stands between them stays on it. */
const LINES = new Set('FROM WHERE GROUP HAVING ORDER ON SET VALUES INTO LIMIT OFFSET UNION INTERSECT EXCEPT'.split(' ')), LINES_OF = { postgresql: new Set(['OPTION', 'CONNECT', 'START']), mysql: new Set(['OPTION', 'START']), mariadb: new Set(['OPTION', 'START']), oracle: new Set(['OPTION', 'CONNECT', 'START', 'MINUS']), sqlserver: new Set(['OPTION', 'CONNECT', 'FETCH']) };

/** A clause with everything up to a place in it. What begins a line in it goes to the right. */
function plain(at, box, place) { const own = clause(at, box, { goesOn: true }); if (place !== undefined) at.until(own, place); return own; }
/** The same in a statement with a fault, where also another query or another statement may follow. */
const MORE = new Set('SELECT WITH INSERT UPDATE DELETE REPLACE'.split(' ')), MORE_OF = { h2: new Set(['MINUS', 'START']), oracle: new Set(['MINUS']), mysql: new Set(['QUALIFY']), sqlserver: new Set('IF BEGIN END ELSE MERGE GRANT REVOKE ROLLBACK TRUNCATE COMMIT DECLARE ALTER EXEC CREATE DROP RETURN USE START'.split(' ')) };
const isMore = at => at.leaf.token.kind === 'word' && (MORE.has(at.leaf.token.upper) || (MORE_OF[at.dialect]?.has(at.leaf.token.upper) ?? false));
/** Whether the next word begins a line where nothing else says what it is. */
const isLine = at => at.leaf.token.kind === 'word' && (LINES.has(at.leaf.token.upper) && !(at.leaf.token.upper === 'LIMIT' && at.dialect === 'sqlserver') || LINES_OF[at.dialect]?.has(at.leaf.token.upper));
/** Between words that nothing is known of: as many blanks as there are. */
const RAW = gap(0, 1e6, 0, true, 0);
/** The order of the clauses. Behind the words that the reader knows, a clause begins a line only where it may still come. */
const ORDER = { INSERT: 1, UPDATE: 1, DELETE: 1, SELECT: 1, INTO: 2, FROM: 3, SET: 3, WHERE: 4, GROUP: 5, HAVING: 6, UNION: 7, INTERSECT: 7, EXCEPT: 7, MINUS: 7, ORDER: 8, LIMIT: 9, OFFSET: 9, FETCH: 9, VALUES: 10 };
function isNext(at) {
  const rank = ORDER[at.leaf.token.upper] ?? 0; let depth = 0;
  for (let index = at.indexOf(at.leaf.start) - 1; index >= 0; index--) { const { token, text } = at.leaves[index]; if (text === ')') depth++; else if (text === '(') { if (!depth--) return true; } else if (!depth && token?.kind === 'word' && ORDER[token.upper]) return rank > ORDER[token.upper] || rank === 7 && ORDER[token.upper] === 7; } return false;
}
/** The end of a statement of which nothing is known. It keeps its blanks up to a word that begins a line. place: where it ends. isOdd: the statement has a fault; what begins a line in it stands at the left. open: how many parentheses are open before it: nothing begins a line in these. */
function foreign(at, box, own = box.kids.at(-1) ?? box, place = Infinity, isOdd = false, open = 0) {
  let depth = open, isOn = false, isRaw = true, isFirst = true; if (!own.isLeaf && at.leaf) own.goesOn = true;
  while (at.leaf && !at.has(place)) {
    const isNew = !depth && !(isOdd && isFirst && !isNext(at)) && (isLine(at) && !(isOn && at.is('SET')) || isOdd && isMore(at)); if (isNew) { isOn = at.is('ON'); own = isOdd ? at.open(box, { gap: GAPS.LINE }) : plain(at, box); }
    if (at.sign('(')) depth++; else if (at.sign(')')) depth--; const leaf = at.take(own.isLeaf ? box : own), gap = isNew || isFirst || !isRaw ? undefined : isOdd ? GAPS.ASIS : RAW; leaf.set(isOdd ? { isPinned: true, gap } : { gap }); if (isNew) isRaw = false; isFirst = false;
    if (isNew && at.leaf && !at.sign('(') && !(isOdd && (isLine(at) || isMore(at)))) at.take(own, { gap: GAPS.ONE });
  }
}

/** The commas between nodes of which the reader keeps none. */
function commasOf(at, nodes) { return nodes.slice(1).map((node, index) => at.leaves.slice(at.indexOf(nodes[index].end), at.indexOf(node.start)).find(leaf => leaf.text === ',')?.token).filter(Boolean); }
/** ( a, b ): the names behind the table of an INSERT. The blank before them stays as it is, but behind the word INSERT there is always one. With a line break in them, or where they are not short, they begin where the line does. */
function columnNames(at, box, columns, isBehindWord = false) {
  const { INSERT_EL_WRAP: wrapping, INSERT_CLOSING: closing } = at.style, isBroken = closing > 2 || wrapping === 1 && columns.length > 1 || at.breaksIn(at.leaf.start, columns.at(-1).end) || at.leaves[at.indexOf(columns.at(-1).end)]?.lines > 0, commas = commasOf(at, columns);
  const isTight = !isBehindWord && !at.leaf.blanks && !at.leaf.lines, opening = isTight ? undefined : openingOf(at, 'INSERT'), align = at.clauses?.align, wrap = wrapBy(at, 'INSERT_EL_WRAP'); if (isBroken && !opening) at.leaf.isLevel = true;
  // On a line of its own the parenthesis counts from the clauses, which is not where the line begins if words stand before the INSERT.
  if (wrap) wrap.isHeld = true; cortege(at, at.open(box, opening && align ? { gap: opening.gap, align, shift: opening.indent } : opening ?? { gap: isBehindWord ? GAPS.CLOSE : gap(0, 1), indent: isBroken || !areShort(at, columns) ? 0 : at.step }), columns, commas, { isTight: true, by: 'INSERT', comma: commaPlace(at, choiceOf(at, 'INSERT_EL_COMMA'), commas), wrap, each: (name, into) => named(at, into, name.end) });
}
/** A column up to a place: home.street, tags[1]. */
function named(at, into, place) {
  let depth = 0; while (at.leaf && !at.has(place)) { const before = at.leaves[at.at - 1].text, isBeside = at.sign('[') || depth > 0 && (at.sign(']') || at.leaf.text[0] === ':' || before === '['); if (at.sign('[')) depth++; else if (at.sign(']')) depth--; at.take(into, isBeside ? { gap: GAPS.NONE } : depth && before === ':' ? { gap: GAPS.SAME } : undefined); }
}
/** SET a = 1, b = 2: the words up to the first of them have been taken. The = signs stand in one column, but one that has no blank before it stays where it is. place: where they stand below the words if a setting asks for that. */
function setList(at, own, nodes, place) {
  const commas = commasOf(at, nodes), equals = at.style.SET_ALIGN_EQUAL_SIGN ? new Column() : undefined, comma = commas.length ? commaPlace(at, choiceOf(at, 'SET_EL_COMMA'), commas) : 'end', list = elements(at, own, place, 'SET_EL_LINE'), isUnder = isBelow(at, 'SET_EL_LINE'), isFilled = at.style.SET_EL_WRAP % 3 === 0, indent = at.style.QUERY_ALIGN_ELEMENTS || isUnder || comma === 'begin' ? at.step : 0;
  commaList(at, list, nodes, commas, {
    // Breaks as they are written, the choice 0, do not keep a long line from being broken here.
    wrap: isUnder && at.style.SET_EL_WRAP === 2 ? wrapOf(at, 'always') : isFilled ? wrapOf(at, 'needed') : wrapBy(at, 'SET_EL_WRAP'), comma, after: isFilled ? GAPS.CLOSE : undefined,
    props: { isNear: comma !== 'begin' }, each: (node, box) => at.node(node, box, undefined, (item, into) => {
      if (item.variable) { variable(at, item, into, box, equals); return; } const sign = item.equals ?? item.token; if (item.target?.kind === 'column') { at.until(into, item.target); named(at, into, item.target.end); } else if (item.target?.kind === 'tuple' && at.dialect === 'sqlite') { const own = at.open(into, { isAnchor: true }); at.take(own); at.until(own, item.target.end, { indent: at.step }); } else if (item.target) at.node(item.target, into); if (sign) at.until(into, sign.start);
      if (sign && at.leaf?.start === sign.start) at.take(into, { gap: EQUALS, indent, column: sign.value === '=' || sign.value === ':=' ? equals : undefined, from: box }); if (item.operator === '.') at.until(into, item.end, { gap: undefined }, '('); if (item.operator === '.' && at.sign('(')) at.take(into, { gap: gap(0, 1) }); if (item.value) { at.until(into, item.value); at.node(item.value, into, { gap: EQUALS, indent }); }
    })
  });
}
/** SET @a = b = c of SQL Server: the first sign belongs to the column of the others. */
function variable(at, item, into, from, column) {
  at.node(item.variable, into); at.take(into, { gap: EQUALS, indent: at.step, column: at.sign('=') ? column : undefined, from }); const { step } = at, own = at.open(into, { gap: EQUALS, indent: step }); if (item.target) { at.node(item.target, own); at.until(own, item.value, { indent: step }); at.node(item.value, own); } else at.node(item.value, own);
}
/** A clause that begins with words and has assignments. */
function sets(at, box, nodes, place = nodes[0]) { const own = plain(at, box, place); if (nodes.length) setList(at, own, nodes); return own; }
/** A condition of a MERGE. However short a query in it is, each of its clauses has a line, unless a routine contains the MERGE. */
function merging(at, node, into) { const { isMerging } = at; at.isMerging = at.isInBlock === undefined && !mayShare(at); at.node(node, into, { indent: at.step }); at.isMerging = isMerging; }
/** SET a = 1, b = 2 behind words of the same clause. In a routine they stay on its line where they fit. Several that a setting puts below the words count from the last of these. */
function assigned(at, own, sets) {
  let last = at.indexOf(sets[0].start) - 1; while (at.leaves[last].isComment) last--; const isShort = at.isInBlock !== undefined && at.mode === 'lines' && !at.leaves[last + 1].lines && !at.breaksIn(sets[0].start, sets.at(-1).end);
  if (sets.length > 1 && !isShort && isBelow(at, 'SET_EL_LINE')) { const word = new Align(), isFirst = at.at >= last; at.until(own, at.leaves[last].start); at.take(own, { align: word, ...(isFirst ? undefined : { gap: GAPS.ONE }) }); setList(at, own, sets, { align: word, shift: at.step, indent: undefined }); return; }
  at.words(own, sets[0]); if (at.leaves[at.at]?.isComment && !at.leaves[at.at].isLine) at.comments(own, at.clauses?.align ? { align: at.clauses.align, shift: at.step } : { indent: at.step }); if (isShort) inMode(at, 'chop', at.clauses, () => setList(at, own, sets)); else setList(at, own, sets);
}

/** Whether the setting puts the table of an INSERT below INTO. In a block only that of an INSERT INTO with its columns that is not brief. */
function isTableBelow(at, { start, target, columns }) {
  if (!at.isInBlock) return isBelow(at, 'INSERT_TABLE_EL_LINE'); const end = columns?.length ? at.leaves[at.indexOf(columns.at(-1).end)]?.end : target.end; return at.style.INSERT_TABLE_EL_LINE === 101 && !isBrief(at, start, end, 73);
}

module.exports = { assigned, columnNames, commasOf, foreign, isLine, isTableBelow, merging, plain, setList, sets };
