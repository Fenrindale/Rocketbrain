'use strict';

const { clauses, elementsOf, gapOf, listOf, partsOf, table, wordsOf } = require('./clauses');
const { body, enclosed, isMySql } = require('./definitions-parts');
const { inner } = require('./definitions-blanks');
const { STORAGE } = require('./definitions-signs');
const { Align, GAPS, Wrap } = require('./engine');
const { AS_WRITTEN } = require('./queries');

// What stands behind the columns of a new table: options and partitions, and the tables that have no list of columns.

/** The options of a new table that stand below each other, and the others, which stay behind the one before them. */
const LAST_OPTIONS = new Set(['AS', 'SELECT', 'WITH', 'IGNORE', 'REPLACE']), WORDS_OF_OPTIONS = new Set(['CHARSET', 'CHARACTER', 'SET', 'COLLATE', 'DIRECTORY']);
const BEFORE_WORDS = new Set(['DEFAULT', 'CHARACTER', 'DATA', 'INDEX']);
const OPTIONS = new Set(['INHERITS', 'USING', 'WITH', 'TABLESPACE']), BESIDE = new Set(['COMMENT', 'PARTITION', 'WITHOUT', 'SERVER', 'OPTIONS']);
/** What the options of a table have in common. */
const inCommon = () => ({ align: new Align(), wrap: new Wrap('needed', { first: true }) });
/** The block of an option behind the parenthesis, by the settings of the group Postfix options. One that does not fit into the line begins the next one. */
const postfix = ({ step, style, isPacked }, isFirst, { align, wrap }) => ({ wrap, align: style.POST_OPT_ALIGN ? align : undefined, isAnchor: true, indent: style.POST_OPT_INDENT ? step : 0, gap: !isPacked && (isFirst ? style.POST_OPT_WRAP_1 : style.POST_OPT_WRAP_2) ? GAPS.LINE : isFirst ? GAPS.CLOSE : undefined });
function tableOptions(at, node, box, end) {
  const shared = inCommon(), parts = partsOf(node), isOfMySql = isMySql(at); let own, isListed = false, isValue = false;
  while (at.leaf && !at.has(end)) {
    const { leaf } = at, word = leaf.token.kind === 'word' ? leaf.token.upper : undefined; if (isOfMySql && word === 'WITH' && at.next(1, 'SYSTEM')) { own = at.open(box, postfix(at, !isListed, shared)); own.goesOn = true; isListed = true; for (let count = 0; count < 3 && at.leaf; count++) at.take(own); own = undefined; continue; } if (word === 'AS' || isOfMySql && LAST_OPTIONS.has(word)) return;
    if (word === 'PARTITION' && !isValue) { partitioned(at, node, box, parts, end); own = undefined; continue; }
    if (isOfMySql ? word !== undefined && !isValue : OPTIONS.has(word) || BESIDE.has(word)) {
      const isBeside = BESIDE.has(word), props = isBeside ? { indent: at.style.POST_OPT_INDENT || word === 'COMMENT' ? at.step : 0 } : postfix(at, !isListed, shared); if (at.leaves[at.at - 1].text === ',') props.gap ??= gapOf(at); own = at.open(box, props); own.goesOn = true; isListed ||= !isBeside; at.take(own); isValue = isOfMySql; continue;
    }
    // DEFAULT CHARACTER SET, DATA DIRECTORY: the words of a name. Behind them comes one value.
    isValue = isValue && (leaf.text === '=' || word !== undefined && WORDS_OF_OPTIONS.has(word) && BEFORE_WORDS.has(at.leaves[at.at - 1].token?.upper));
    if (leaf.text === '(' && leaf.token.kind === 'symbol') { if (at.leaves[at.at - 1].token.upper === 'INHERITS') listOf(at, parts, own, 'under'); else if (at.leaves[at.at - 1].token.upper === 'OPTIONS') listOf(at, parts, own); else withList(at, parts, own ?? box); isValue = false; } else at.take(own ?? box, { gap: isOfMySql && (at.leaves[at.at - 2]?.token?.upper === 'COMMENT' || at.leaves[at.at - 1].text === ',') ? gapOf(at) : undefined });
  }
}
/** WITH (fillfactor = 70, b = 5) of PostgreSQL: a blank on both sides of every sign, but none is added for OIDS and what follows it. */
function withList(at, parts, into) {
  if (at.dialect !== 'postgresql') { listOf(at, parts, into); return; } const found = elementsOf(at); if (!found) { at.take(into); return; } at.take(into, { indent: at.step });
  let hasIds = false; found.items.forEach((item, index) => { hasIds ||= at.is('OIDS'); while (at.leaf && !at.has(item.end)) { const isValue = at.leaves[at.at - 1].text === '='; at.take(into, hasIds && (at.sign('=') && at.leaves[at.at - 1].token?.upper !== 'FILLFACTOR' || isValue && !/^(?:true|false|on|off)$/iu.test(at.leaf.text)) ? { gap: AS_WRITTEN } : undefined); } if (index < found.items.length - 1) at.until(into, found.items[index + 1].start); }); at.until(into, found.close.start); at.take(into);
}
/** PARTITION BY RANGE (a) (PARTITION p VALUES …, …) */
function partitioned(at, node, box, parts, end) {
  const own = at.open(box, { indent: box.kids.length ? at.step : 0 }); own.goesOn = true; const first = at.leaf; at.take(own); let below;
  while (at.leaf && !at.has(end) && !at.is('AS', 'WITH', 'TABLESPACE', 'USING', 'PARTITION')) {
    if (at.sign('(')) { const isPartition = at.next(1, 'PARTITION', 'SUBPARTITION'); const found = isPartition && elementsOf(at);
      if (found && isMySql(at)) partitionsOf(at, own, parts, found.items, first); else if (found) enclosed(at, own, found.items, (item, list, indent) => { const one = at.open(list, { indent }); one.goesOn = true; wordsOf(at, parts, one, item.end, { indent: at.step }, true); }, true); else listOf(at, parts, below ?? own); continue; } const { leaf } = at; if (isMySql(at) && (at.is('SELECT', 'IGNORE', 'REPLACE'))) return;
    if (isMySql(at) && at.is('RANGE', 'LIST', 'HASH', 'KEY') && !at.next(1, 'ALGORITHM') && at.leaves[at.at - 1].token?.upper !== 'LINEAR') { below = at.open(own, { indent: at.step }); below.goesOn = true; at.take(below); at.word(below, 'COLUMNS'); continue; } if (leaf.token.kind === 'word' && /^(?:SUB)?PARTITION/u.test(leaf.token.upper)) below = undefined; at.take(own);
  }
}
/** The partitions of MySQL, in the block of PARTITION BY, whose first word is given. The step of a partition counts for its words as soon as something before it has begun a line, unless PARTITION BY has a line of its own. */
function partitionsOf(at, own, parts, items, first) {
  const { step } = at, place = { gap: AS_WRITTEN, indent: step }, isBelow = first.lines > 0; let isBroken = at.breaksIn(first.end, at.leaf.start); at.take(own, place);
  for (const item of items) { at.until(own, item.start, place); isBroken ||= at.style.keepsBreaks && at.leaf.lines > 0; const one = at.open(own, { ...place, isCounted: isBroken && !isBelow }); one.goesOn = true; wordsOf(at, parts, one, item.end, { indent: step }, true); }
  at.until(own, undefined, undefined, ')'); at.take(own, place);
}
/** What stands in a parenthesis that the original does not look into: every word has a line of its own there, but the signs do not begin one. */
function spelled(at, own, end) { while (at.leaf && !at.has(end)) { const { leaf } = at, isSize = /^[KMGTPE]$/iu.test(leaf.text) && at.leaves[at.at - 1].token?.kind === 'number'; at.take(own, isSize ? { gap: AS_WRITTEN } : own.kids.length && (leaf.token.kind !== 'symbol' || leaf.text === '.') && at.leaves[at.at - 1].text !== '.' ? { gap: GAPS.LINE, indent: 0 } : { gap: leaf.text === '=' && !(at.dialect === 'postgresql' && STORAGE.has(at.leaves[at.at - 1].token?.upper)) ? gapOf(at) : undefined }); } }
/** A partition of Oracle: PARTITION p VALUES LESS THAN (…) TABLESPACE x. */
const PARTITION = table('VALUES -TABLESPACE -STORAGE -PCTFREE -INITRANS -LOGGING -NOLOGGING -COMPRESS -NOCOMPRESS -SEGMENT -LOB');
/** A parenthesis behind the columns with a line for each of its elements. */
function listing(at, node, box, parts, isUnread = false) {
  const found = elementsOf(at); if (!found?.items.length) { listOf(at, parts, box); return; }
  body(at, box, found.items, (item, own) => { if (at.is('PARTITION', 'SUBPARTITION')) { own.goesOn = true; at.take(own); clauses(at, node, own, PARTITION, { end: item.end, parts }); } else if (at.is('CONSTRAINT', 'PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK') || at.dialect === 'sqlite' || at.dialect === 'postgresql' && !isUnread) { own.goesOn = true; wordsOf(at, parts, own, item.end, { indent: at.step }); } else spelled(at, own, item.end); }, at.dialect === 'oracle');
}
/** The words of Oracle before a parenthesis that has a line for each element. */
const LISTED = new Set(['STORAGE', 'AS', 'SECUREFILE', 'BASICFILE', 'LIST', 'IN', 'TEMPLATE']);
/** Whether STORE AS SECUREFILE name stands before the next parenthesis. */
function isStored(at) { for (let index = at.at - 1; index > at.at - 6 && at.leaves[index]?.token?.kind !== 'symbol'; index--) if (at.leaves[index]?.token?.upper === 'STORE') return true; return false; }
function optionsOfOracle(at, node, box, end, isHeadless = false) {
  at.spaced = inner(at, false);
  const parts = partsOf(node), shared = inCommon(); let own = box, isFirst = true, isLast = false, isNested = false;
  // ON COMMIT, which stands right behind the columns, and TABLESPACE have lines of their own but for the first of them. Behind LOB (…) none has.
  const begin = words => { const props = postfix(at, isFirst, shared); if (props.gap === GAPS.CLOSE && at.leaves[at.at - 1].text !== ')') props.gap = undefined; own = at.open(box, words > 1 && !isHeadless ? props : { indent: at.step }); if (words > 1) isFirst = false; own.goesOn = true; for (let count = 0; count < words && at.leaf && !at.has(end); count++) at.take(own); };
  while (at.leaf && !at.has(end)) {
    if (at.is('AS') && at.next(1, 'SELECT', 'WITH')) return; const before = at.leaves[at.at - 1]?.token?.upper;
    // ON COMMIT DELETE ROWS, TABLESPACE users and NESTED TABLE … are clauses, all others stand below the table.
    isLast ||= at.is('LOB') || at.is('ON') && at.leaves[at.at - 1]?.text !== ')'; if (!isLast && at.is('ON', 'TABLESPACE')) { begin(at.is('ON') ? 4 : 2); own = box; continue; } if (at.is('NESTED')) { isNested = true; begin(1); continue; }
    if (!at.sign('(')) { at.take(own, at.is('AS') && own === box ? { indent: 0 } : undefined); continue; }
    if (LISTED.has(before) || !isNested && isStored(at) || at.leaves[at.at - 2]?.token?.upper === 'OF' || at.next(1, 'PARTITION', 'SUBPARTITION') && before !== undefined && !at.leaves[at.at - 1].isComment) listing(at, node, box, parts); else listOf(at, parts, own); own = box;
  }
}
const optionsOf = (at, node, box, end) => { if (at.dialect === 'oracle') optionsOfOracle(at, node, box, end); else if (isMySql(at) || at.dialect === 'postgresql') tableOptions(at, node, box, end); else { at.spaced = at.dialect === 'sqlserver' ? inner(at, true) : at.dialect === 'sqlite' ? { from: at.at, to: at.end } : undefined; clauses(at, node, box, SERVER_OPTIONS, { end, outer: [QUERY] }); } };
const SERVER_OPTIONS = table('TEXTIMAGE~ON FILESTREAM~ON WITHOUT', { WITH: { props: { isAnchor: true }, isMoved: true, setting: 'POST_OPT_WRAP_1', indentBy: 'POST_OPT_INDENT' }, '-ON': { rule: placeOf } });
/** ON ps (a) of SQL Server: the column that the rows are parted by stands like those of the table. */
function placeOf(at, node, box, { indent, parts }) { at.take(box, { indent }); at.take(box, { indent }); if (at.sign('(')) listing(at, node, box, parts); return undefined; }
/** A new table without a list of columns: LIKE, PARTITION OF, OF a type, or only a query. */
const BARE = table('LIKE PARTITION FOR -WITH -TABLESPACE -ON -USING -OF', { PARTITION_BY: {} }), BOUNDS = table('FROM IN WITH');
const QUERY = table('AS');
/** What stands behind the name of a table without columns, or behind the bare names of its columns. The original does not know the words in WITH (…) there, unless the table has a type and elements. */
function bareOptions(at, node, box, parts, end, isTyped = false) {
  let hasElements = false; while (at.leaf && !at.has(end) && !(at.is('AS') && node.query)) {
    if (at.is('PARTITION')) partitioned(at, node, box, parts, end); else if (at.is('ON') && at.dialect === 'postgresql') { at.take(box); at.take(box); } else if (!at.sign('(')) at.take(box, { gap: gapOf(at) });
    else if (at.leaves[at.at - 1].token?.upper !== 'WITH') { hasElements = true; listing(at, node, box, parts); } else if (isTyped && hasElements) withList(at, parts, box); else listing(at, node, box, parts, true);
  }
}
function headless(at, node, box, end) {
  const parts = partsOf(node), { step } = at; if (at.dialect === 'postgresql' || at.dialect === 'sqlite') {
    at.until(box, node.target.end); if (at.is('PARTITION') && at.next(1, 'OF')) { const own = at.open(box, { indent: step, isNest: true }); own.goesOn = true; while (at.leaf && !at.has(end) && !at.is('WITH', 'TABLESPACE') && !(own.kids.length > 1 && at.is('PARTITION'))) if (at.is('VALUES')) { at.take(own); if (at.is('WITH')) at.spaced = { from: at.at, to: at.end }; clauses(at, node, own, BOUNDS, { end: closeOf(at, end), parts }); } else if (at.sign('(')) listOf(at, parts, own); else at.take(own); }
    const isTyped = at.is('OF'); if (isTyped) { const own = at.open(box, { indent: step }); own.goesOn = true; at.take(own); at.take(own); while (at.sign('.')) { at.take(own); at.take(own); } } bareOptions(at, node, box, parts, end, isTyped); return;
  }
  if (at.dialect === 'oracle') { optionsOfOracle(at, node, box, end, true); return; } clauses(at, node, box, BARE, { end, parts, outer: [QUERY] });
}
/** The end of the last parenthesis of FROM (…) TO (…), WITH (…) or IN (…). */
function closeOf(at, end) { let depth = 0; for (let index = at.at; index < at.end && at.leaves[index].start < end; index++) { const { text, token } = at.leaves[index]; if (token?.kind !== 'symbol') continue; if (text === '(') depth++; else if (text === ')' && !--depth && at.leaves[index + 1]?.token?.upper !== 'TO') return at.leaves[index].end; } return end; }

module.exports = { PARTITION, bareOptions, headless, inCommon, listing, optionsOf, postfix, partitioned, spelled };
