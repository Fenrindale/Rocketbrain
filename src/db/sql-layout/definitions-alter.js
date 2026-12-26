'use strict';

const { clauses, elementsOf, gapOf, listOf, partsOf, table, wordsOf } = require('./clauses');
const { spaceOut } = require('./definitions-blanks');
const { PARTITION, partitioned } = require('./definitions-options');
const { columnsOf, isMySql } = require('./definitions-parts');
const { isShortList } = require('./lists');
const { AS_WRITTEN } = require('./queries');
const { Align, GAPS } = require('./engine');

// ALTER TABLE: every action begins a line, and RENAME.

/** Whether another instruction stands behind a comma. */
function isSeveral(at) { let depth = 0; for (let index = at.at; index < at.end - 1; index++) { const { token, text } = at.leaves[index]; if (token?.kind !== 'symbol') continue; if (text === '(') depth++; else if (text === ')') depth--; else if (text === ',' && !depth && INSTRUCTIONS.includes(at.leaves[index + 1].token?.upper)) return true; } return false; }

const rules = {
  'alter-table'(node, box, at) {
    // Instructions that need no line of their own stand below the first one where they get one.
    spaceOut(at); box.goesOn = true; const { inTable, style, step } = at, beside = (style.TABLE_ALTER_INSTRUCTION_WRAP !== 1 || at.leaf?.isFixed) && style.TABLE_ALTER_INSTRUCTION_ALIGN && isSeveral(at) ? { align: new Align(), isAnchor: true } : undefined, columns = Object.assign(columnsOf(at), { isLoose: true }), indent = style.TABLE_ALTER_INSTRUCTION_INDENT ? step : 0, { actions } = node, inner = style.TABLE_ALTER_ITEM_INDENT ? step : 0; let next = 0, isBelow = false, isList = false, own, list, verb;
    if (node.target) { while (at.leaf && !at.has(node.target.start)) at.take(box, { gap: gapOf(at) }); at.node(node.target, box, { indent: step }); } while (at.leaf && !at.is(...INSTRUCTIONS) && !at.has(actions[0]?.start ?? node.end)) at.take(box);
    while (at.leaf) {
      while (actions[next] && (actions[next].end <= at.leaf.start)) next++; const action = actions[next];
      // DROP CONSTRAINT c DROP INDEX of Oracle is one change.
      if (own && at.dialect === 'oracle' && at.is('DROP') && at.next(1, 'INDEX')) { at.take(own); at.take(own); continue; }
      // Where a database takes one change at a time the original does not know what follows it.
      if (own && at.sign(',') && (SINGLE.has(at.dialect) && (LONE.has(at.dialect) || at.next(1, 'ADD', 'DROP', 'ALTER', 'MODIFY', 'RENAME')) || at.dialect === 'postgresql' && (at.next(1, ...ALONE_OF_POSTGRES) || at.next(1, ...INSTRUCTIONS) && !at.next(1, ...OF_POSTGRES) || verb === 'RENAME'))) { const into = at.dialect === 'sqlserver' ? own : box, props = into === own ? { indent: step } : { indent: 0 }; while (at.leaf) at.take(into, at.sign('(') ? { ...props, gap: AS_WRITTEN } : props); break; }
      if (!own || at.sign(',') && at.next(1, ...INSTRUCTIONS) || at.is(...INSTRUCTIONS) && !at.isWithin && action && (action.start === at.leaf.start || action.start > at.leaf.start && !at.sign(','))) {
        const isFirst = !own; if (at.sign(',')) at.take(box, { gap: GAPS.NONE }); const isAlone = beginsLine(at, isFirst); isBelow = style.TABLE_ALTER_INSTRUCTION_WRAP === 1 && isAlone; at.isInLine = !isBelow && !at.leaf.lines; const isAdded = at.is('ADD') && !at.next(1, 'CONSTRAINT') && (isBelow || isAlone && (isFirst || at.leaf.lines > 0));
        isList = false; list = at.further = undefined; at.isWithin = at.is('WITH'); verb = at.leaf.token?.upper; own = at.open(box, { gap: isBelow ? GAPS.LINE : undefined, indent, ...beside }); own.goesOn = true; at.inTable = isAdded ? columns : undefined; columns.line = own;
        // ADD a int, b int and ADD (a int, b int): the elements of one instruction have a block of their own.
        const { start } = at.leaf, others = actions.slice(next + (action?.start === start ? 1 : 0)), isMany = others.length && !isOther(at, action ?? others[0], actions[next + 1]);
        if (action && action.start > start) at.until(own, action.start, undefined, '(');
        // DROP (a, b) of Oracle is a list like every other one.
        if (at.sign('(') && verb === 'DROP' && at.dialect === 'oracle') { listOf(at, partsOf(node), own); continue; }
        if (at.sign('(') && action && !(verb === 'DROP' && style.TABLE_ALTER_ITEM_WRAP === 1)) { const isLone = !(elementsOf(at)?.items.length > 1); at.inTable = undefined; at.take(own, { gap: isMySql(at) && at.leaves[at.at - 1].token?.upper !== 'ADD' ? GAPS.CLOSE : AS_WRITTEN }); const isWrapped = style.TABLE_ALTER_ITEM_WRAP === 1, isShortWay = at.isInLine && isShortParen(at), align = isWrapped || !style.TABLE_ALTER_ITEM_ALIGN || isLone ? undefined : new Align({ isBase: true }), list = align || isWrapped ? at.open(own, { indent: inner }) : own, first = at.at, isLined = style.TABLE_ALTER_ITEM_WRAP === 2; list.goesOn = true; while (at.leaf && !at.sign(')')) { const item = actions[next++]; if (!item) break; at.node(item, list, isWrapped ? isShortWay ? at.at === first ? { gap: GAPS.TIGHT } : { gap: GAPS.LINE, indent: inner } : { gap: GAPS.LINE } : { align, isAnchor: at.at === first && align !== undefined, indent: align ? 0 : inner, gap: at.at === first ? GAPS.TIGHT : isLined ? GAPS.ONE : AS_WRITTEN }); while (at.sign(',')) at.take(list, { gap: isWrapped || isLined ? GAPS.NONE : undefined, indent: list !== own && at.leaves[first].lines ? step - inner : step }); } at.until(own, undefined, undefined, ')'); at.take(own); continue; }
        if (isMany) { at.inTable = undefined; if (action?.start === start) { at.isFollowed = true; at.further = action.column && !at.leaves[at.indexOf(action.column.start)].lines ? { isOn: true, isSeen: false } : undefined; const first = at.node(action, own); at.isFollowed = false; next++; list = action.column && at.leaves[at.indexOf(action.column.start)].lines ? first.kids.find(({ kids }) => kids.length) : undefined; } isList = true; continue; }
      }
      // Only SQL Server leaves a comma in front of the next element, unless a setting says where elements stand.
      if (isList && at.sign(',')) { at.take(list ?? own, { gap: at.dialect !== 'sqlserver' || style.TABLE_ALTER_ITEM_WRAP ? GAPS.NONE : undefined, indent: list ? 0 : step }); continue; }
      if (!at.leaf) break; if (action && at.isWithin && at.leaf.start <= action.start) { at.until(own, action.start); directly(at, action, own); next++; } else if (action && at.leaf.start <= action.start) { at.until(list ?? own, action.start); at.isFollowed = isList && actions[next + 1] !== undefined; at.node(action, list ?? own, { ...(own.kids.length && !list ? { indent: inner } : undefined), gap: at.leaves[at.at - 1].text !== ',' ? undefined : style.TABLE_ALTER_ITEM_WRAP === 2 ? GAPS.ONE : at.dialect === 'sqlserver' ? AS_WRITTEN : undefined }); at.isFollowed = false; next++; } else at.take(list ?? own);
    } at.inTable = inTable; at.isWithin = false; at.further = undefined;
  },
  'alter-action'(node, box, at) {
    box.goesOn = true; const { step, dialect, isFollowed } = at, parts = partsOf(node), item = node.column ?? node.constraint, isLined = at.style.TABLE_ALTER_ITEM_WRAP === 1, inner = at.style.TABLE_ALTER_ITEM_INDENT ? step : 0; let end = node.end;
    if (!item) {
      // Items on new lines: several names, and what stands in a parenthesis.
      if (isLined && isFollowed && at.is('DROP') && (dialect === 'sqlserver' || dialect === 'h2') || isLined && isMySql(at) && at.is('DROP') && at.next(1, 'PARTITION') && at.leaves[at.at + 3]?.text === ',' && !INSTRUCTIONS.includes(at.leaves[at.at + 4]?.token?.upper)) { at.take(box); if (at.is('CONSTRAINT')) at.take(box); at.take(box, { gap: GAPS.LINE, indent: inner }); at.rest(box, { indent: step }); return; }
      if (isLined && linedList(at, box, parts, inner)) return;
      // WITH CHECK CHECK CONSTRAINT c: all behind WITH stands below it. DROP COLUMN a, b: the first name stands further to the right.
      if (dialect === 'sqlserver' && at.isWithin) { at.rest(box); return; } if ((dialect === 'sqlserver' || dialect === 'h2') && isFollowed && at.is('DROP') && at.next(1, 'COLUMN')) { at.take(box); const own = at.open(box, { indent: step }); own.goesOn = true; at.take(own); wordsOf(at, parts, own, end, { indent: step }); return; } if (dialect === 'sqlserver' && at.is('COLUMN')) { box.goesOn = false; at.take(box); at.rest(box, { indent: at.leaf?.lines ? 0 : step }); return; }
      if (at.is('PARTITION') && isMySql(at)) partitioned(at, node, box, parts, end); else if (isMySql(at)) partitions(at, box, parts, inner); else if (dialect === 'oracle' && at.is('ADD') && at.next(1, 'PARTITION', 'SUBPARTITION')) { at.take(box); const own = at.open(box, { indent: step }); own.goesOn = true; at.take(own); clauses(at, node, own, PARTITION, { parts }); }
      clauses(at, node, box, ACTION[dialect] ?? ACTION.usual, { parts }); return;
    }
    const isApart = box.kids.length + (at.has(item.start) ? 0 : 1); while (at.leaf && !at.has(item.start)) at.take(box, { gap: gapOf(at) }); at.isFlat = dialect === 'sqlserver' || dialect === 'h2' && node.word === 'ALTER' ? node.word === 'ALTER' : node.word === 'MODIFY' && at.leaves[at.at - 1]?.text !== '(' && at.leaves[at.at - 1]?.text !== ',';
    // NOT VALID stands beside ADD.
    const all = at.end; if (dialect === 'postgresql' && node.constraint) { const last = at.indexOf(end) - 2; if (at.leaves[last]?.token?.upper === 'NOT' && at.leaves[last + 1]?.token?.upper === 'VALID') { end = at.leaves[last].start; at.end = last; } }
    if (at.isFlat) directly(at, item, box); else at.node(item, box, { indent: isApart ? inner : 0, gap: (node.column ? node.word !== 'CHANGE' && !(dialect === 'h2' && node.word === 'ALTER') : isLined && isFollowed) && !at.isWithin ? [undefined, GAPS.LINE, box.kids.length ? GAPS.ONE : undefined][at.style.TABLE_ALTER_ITEM_WRAP] : undefined }); at.isFlat = false; at.end = all; clauses(at, node, box, ACTION[dialect] ?? ACTION.usual, { parts });
  }
};

/** Lays out a node in the block of the words before it: everything of it stands where these do. */
function directly(at, node, box) { const { end } = at; at.end = Math.min(end, Math.max(at.at, at.indexOf(node.end))); at.rules[node.kind](node, box, at); at.rest(box); at.end = end; }
/** ADD PARTITION (PARTITION p …, …) and REORGANIZE PARTITION p INTO (…) of MySQL: several partitions stand below the first of them. */
function partitions(at, box, parts, inner) {
  let index = at.at; while (index < at.end && !(at.leaves[index].text === '(' && at.leaves[index + 1]?.token?.upper === 'PARTITION')) index++; if (index >= at.end) return;
  if (!box.kids.length) at.take(box); at.until(box, at.leaves[index].start, { indent: at.step }); const { items = [] } = elementsOf(at) ?? {}; at.take(box, { gap: GAPS.CLOSE, indent: at.step });
  const align = items.length > 1 && at.style.TABLE_ALTER_ITEM_ALIGN ? new Align({ isBase: true }) : undefined, list = align ? at.open(box, { indent: inner }) : box; list.goesOn = true;
  for (const [order, item] of items.entries()) { at.until(list, item.start, { gap: AS_WRITTEN }); const one = at.open(list, { align, isAnchor: !order && align !== undefined, indent: align ? 0 : inner, gap: !order ? GAPS.TIGHT : at.style.TABLE_ALTER_ITEM_WRAP === 2 ? GAPS.ONE : AS_WRITTEN }); one.goesOn = true; wordsOf(at, parts, one, item.end, { indent: at.step }, true); }
  if (items.length) { at.until(box, undefined, undefined, ')'); at.take(box, { gap: AS_WRITTEN, indent: at.step }); }
}
/** Whether what stands in the parenthesis with this number, or behind the one that was taken last, is short. Its first element stays beside it where the instruction has no line of its own. */
function isShortParen(at, index = at.at - 1) { let depth = 0, last = index; for (; last < at.end; last++) { const { text, token } = at.leaves[last]; if (token?.kind !== 'symbol') continue; if (text === '(') depth++; else if (text === ')' && !--depth) break; } return isShortList(at, at.leaves[index].end, at.leaves[Math.min(last, at.end - 1)].start); }
/** SET (a = 1, b = 2), INTO (PARTITION p, …) and the like with a line for every element. Gives false where there is no such list, and then takes nothing. */
function linedList(at, box, parts, indent) {
  let index = at.at + 1; while (index < at.end && !(at.leaves[index].text === '(' && LISTS.has(at.leaves[index - 1].token?.upper))) index++; if (index >= at.end || at.leaves[index - 1].token.upper === 'PARTITION' && !isMySql(at)) return false;
  at.until(box, at.leaves[index].start); const isShortWay = at.isInLine && at.leaves[index - 1].token.upper !== 'INTO' && isShortParen(at, index), { items, close } = elementsOf(at) ?? {}; if (!items) return at.until(box); at.take(box, { gap: gapOf(at) }); for (const item of items) { const own = at.open(box, { gap: item === items[0] && isShortWay ? GAPS.TIGHT : GAPS.LINE, indent }); own.goesOn = true; wordsOf(at, parts, own, item.end, { indent: at.step }); if (at.sign(',')) at.take(box, { gap: GAPS.NONE }); } at.until(box, close.start); at.take(box, { gap: GAPS.NONE }); at.rest(box); return true;
}
const LISTS = new Set(['SET', 'RESET', 'INTO', 'PARTITION', 'STORAGE']);
/** What stands behind the words of an action. */
const ACTION = {
  usual: table('DEFAULT AFTER BEFORE'), mysql: table('COLLATE AFTER', { REORGANIZE: {} }), oracle: table('', { '': { list: 'under parts' } }), sqlserver: table('', { WITH: { list: 'parts' }, '-ADD': { opens: true }, '': { list: 'parts' } }),
  postgresql: table('', { '': { list: 'under parts' }, '-ADD': { opens: true, list: 'options' }, ATTACH: { in: table('FROM IN WITH') } })
};
ACTION.mariadb = ACTION.mysql;
/** Whether the next action has a word of its own and does not go on with the one before it. */
function isOther(at, action, next) { if (!next) return true; const first = at.leaves[at.indexOf(next.start)]?.token, before = at.leaves[at.indexOf(next.start) - 1]; return before?.text === ',' ? first?.kind === 'word' && INSTRUCTIONS.includes(first.upper) : true; }
/** The actions of ALTER TABLE that stand below it: of most dialects those that it has itself, the others stay behind the name. */
const SINGLE = new Set(['h2', 'sqlite', 'oracle', 'derby', 'hsqldb', 'sqlserver', 'generic']);
/** The databases that take one element at a time, too. */
const LONE = new Set(['h2', 'sqlite', 'derby', 'hsqldb', 'generic']);
/** The changes that PostgreSQL knows, and those of them that stand in no list. */
const OF_POSTGRES = ['ADD', 'DROP', 'ALTER', 'RENAME', 'SET', 'OWNER', 'ATTACH', 'DETACH', 'VALIDATE', 'ENABLE', 'DISABLE', 'INHERIT', 'NO', 'RESET', 'CLUSTER', 'REPLICA', 'FORCE', 'NOT', 'OF'], ALONE_OF_POSTGRES = ['RENAME', 'ATTACH', 'DETACH'];
const INSTRUCTIONS = ['ADD', 'DROP', 'ALTER', 'MODIFY', 'CHANGE', 'RENAME', 'SET', 'ENABLE', 'DISABLE', 'CHECK', 'NOCHECK', 'SWITCH', 'WITH', 'REBUILD', 'OWNER', 'ATTACH', 'DETACH', 'VALIDATE', 'CONVERT', 'ORDER', 'ENGINE', 'INHERIT', 'NO', 'RESET', 'CLUSTER', 'REPLICA', 'FORCE', 'IMPORT', 'DISCARD', 'TRUNCATE', 'COALESCE', 'REORGANIZE', 'EXCHANGE', 'ANALYZE', 'OPTIMIZE', 'REPAIR', 'REMOVE', 'UPGRADE', 'PARTITION', 'COMMENT', 'AUTO_INCREMENT', 'DEFAULT', 'CHARACTER', 'CHARSET', 'COLLATE', 'ROW_FORMAT', 'LOCK', 'ALGORITHM', 'TABLESPACE', 'SHRINK', 'MOVE', 'LOGGING', 'NOLOGGING', 'CACHE', 'NOCACHE', 'INMEMORY', 'PARALLEL', 'NOPARALLEL', 'PCTFREE', 'READ', 'SPLIT', 'MERGE', 'COMPRESS', 'NOCOMPRESS'];
const ACTIONS = { sqlite: ['RENAME'], h2: ['RENAME', 'ALTER', 'SET'], hsqldb: ['ALTER', 'RENAME', 'SET'], sqlserver: ['ALTER', 'ENABLE', 'DISABLE', 'CHECK', 'NOCHECK', 'SWITCH', 'SET', 'WITH', 'REBUILD'] };
function beginsLine(at, isFirst) { if (at.dialect === 'generic') return isFirst && at.is('ADD', 'ALTER'); if (at.is('ADD', 'DROP')) return true; const own = ACTIONS[at.dialect]; if (at.dialect === 'postgresql') return at.is(...OF_POSTGRES) && !(at.is('ATTACH', 'DETACH') && isOnly(at)); if (at.dialect === 'oracle' && at.is('ALTER', 'CHANGE')) return false; return own ? at.is(...own) : !at.is('RENAME') && !(isMySql(at) && at.is('PARTITION')); }

/** ALTER TABLE ONLY t: a partition is not attached to it. */
const isOnly = at => at.leaves.slice(0, at.at).some(({ token }) => token?.upper === 'ONLY');

module.exports = { rules };
