'use strict';

// Puts a tree of blocks into lines. Whoever builds the tree says for each block what stands before it (a gap), whether it may or must begin a line (a wrap), how far it is
// moved to the right there (an indent) and with which others it begins in the same column (an alignment). This file alone knows the width of a line.

const LONG = 1e6;
/**
 * What may stand between two neighbours: { min, max } blanks where they share a line, { lines } line breaks at least, keep: whether breaks of the text stay, blank: how many blank lines
 * of the text stay. needed: how many line breaks a wrap puts there, 1 without it.
 */
const gap = (min, max, lines = 0, keep = true, blank = 2) => Object.freeze({ min, max, lines, keep, blank });
const GAPS = Object.freeze({
  /** One blank, or the break that the text has. */ SPACE: gap(1, 1), /** One blank and never a break. */ ONE: gap(1, 1, 0, false), /** Nothing, or the break that the text has. */ TIGHT: gap(0, 0), /** Nothing and never a break. */ NONE: gap(0, 0, 0, false),
  /** A new line, with the blank lines that the text has. */ LINE: gap(0, 0, 1), /** A new line and no blank lines. */ NEXT: gap(0, 0, 1, true, 0), /** As it stands in the text. */ ASIS: gap(0, LONG), /** As it stands, but on the same line. */ SAME: gap(0, LONG, 0, false),
  /** One blank or a break, without blank lines. */ CLOSE: gap(1, 1, 0, true, 0), /** Nothing or a break, without blank lines. */ SHUT: gap(0, 0, 0, true, 0), /** A blank line at least. */ APART: gap(0, 0, 2)
});

/**
 * Where a line may be broken. always: before every block that has it, but not before the first one. chop: before all of them as soon as one of them does not fit. needed: before that one which does
 * not fit. One wrap is shared by the blocks of a list. first: the first block may be moved to a new line, too. isLoose: a break that something in one of them has in any case does not use it. isHeld: the first block stays in its line, even if it would fit into the next one. isQuiet: its breaks leave the list around it as it is.
 */
class Wrap {
  constructor(type, { first = false, isLoose = false } = {}) { this.type = type; this.first = first; this.isLoose = isLoose; this.isHeld = false; this.isQuiet = false; this.parent = undefined; this.entry = -1; this.isActive = false; this.chopAt = undefined; this.free = undefined; }
  /** Whether this wrap stands in a block of the other one. A leaf that was let go of it is no longer in it. */
  isIn(other, leaf) { if (this.free?.get(leaf)?.has(other)) return false; for (let now = this; now; now = now.parent) if (now === other) return true; return false; }
  letGo(other, leaf) { this.free ??= new Map(); if (!this.free.has(leaf)) this.free.set(leaf, new Set()); this.free.get(leaf).add(other); }
}
/** Blocks that begin in the same column as the first of them, where they begin a line. isClauses: they are the clauses of one query, whose first words a setting may put elsewhere. isBase: what stands directly in one of the others counts its indent from this column, too, as soon as there was a line break behind the first. */
class Align { constructor({ isBase = false, isClauses = false } = {}) { this.head = undefined; this.isBase = isBase; this.isClauses = isClauses; } }
/** Places within lines that stand in one column over several lines: the AS of a list, the types of a table. Each is counted from the block that begins its line. isPlain: it is counted from the beginning of the line. isTable: it takes every member, also those without a blank before them. */
class Column {
  constructor({ isPlain = false, isTable = false } = {}) { this.width = undefined; this.members = []; this.reaches = new Map(); this.falls = 0; this.isPlain = isPlain; this.isTable = isTable; }
  startOf(from) { return this.isPlain ? 0 : from.head.at; }
  /** How far a member reaches. Where a line break brings the widest one back to the left, the column goes with it only while that is its first member. */
  reach(leaf, reached) {
    const isWidest = this.reaches.get(leaf) === this.width && this.reaches.keys().next().value === leaf; this.reaches.set(leaf, reached); if (!(reached <= this.width)) this.width = reached;
    else if (isWidest && reached < this.width && this.falls < 9) { this.falls++; this.width = 0; for (const width of this.reaches.values()) if (width > this.width) this.width = width; }
  }
}

/** A part of the text. kids: its blocks and leaves in the order of the text. */
class Block {
  constructor(props) { this.kids = []; this.parent = undefined; this.head = undefined; this.gap = undefined; this.wrap = undefined; this.indent = 0; this.align = undefined; this.shift = 0; this.isBeyond = false; this.isAside = false; this.behind = undefined; this.column = undefined; this.from = undefined; this.led = undefined; this.lead = 0; this.isAnchor = false; this.isNear = false; this.isNest = false; this.isCounted = false; this.isListed = false; this.isFar = false; this.order = 0; this.isGlued = false; this.isAlone = false; this.isPrior = false; this.prior = undefined; this.chops = undefined; this.isMulti = false; this.within = undefined; if (props) Object.assign(this, props); }
  get isLeaf() { return false; }
  /**
   * Adds a block or a leaf and gives it back. props: gap, wrap, indent (in blanks), align with shift (blanks to the right of the others; isBeyond: a break of the text stays below it only where the line would be too long without that break), behind (a leaf: a line that begins with this block goes to the
   * column behind it), column with from (the block at the beginning of the line), led (a block that has to begin a line for it) and lead (not this leaf stands in the column, but the one before it, and this one so many places behind the column), isAnchor: the indents in it are counted from its own column and not from that of its line; isFar: not for this one; isNear: like isAnchor, but only
   * for what stands directly in the block, or in the one that it begins with. isNest: the indent of a block in it counts for what stands in that block, too, as soon as something before it in the nest begins a line. isCounted: the indent of a block counts for what stands in it also where the block does not begin a line. isAside: its indent moves only its first line. isListed: one of the statements of a block. isGlued: no break of the text stays before it. isAlone: it begins a line as soon as it, or the block prior to it, has several lines (that one isPrior). chops: a wrap that is used as soon as this block has several lines. within: a wrap of the block prior to this one, which goes before those in this one.
   */
  add(kid, props) { if (props) kid.set(props); this.kids.push(kid); kid.parent = this; return kid; }
  set(props) { for (const key in props) if (props[key] !== undefined) this[key] = props[key]; return this; }
}
/** A word, a sign or a comment. lines, blanks: the breaks and the blanks before it in the text. isQuiet: its break comes from a quiet wrap. aside: how far it alone stands to the right of where its block begins. */
class Leaf extends Block {
  constructor(props) { super(); this.index = -1; this.lines = 0; this.blanks = 0; this.breaks = 0; this.space = 0; this.at = 0; this.to = 0; this.isQuiet = false; this.aside = 0; this.own = undefined; this.wraps = undefined; this.ends = undefined; Object.assign(this, props); }
  get isLeaf() { return true; }
}

/** The leaves of a tree in their order, each with the blocks that begin with it, the outer ones first. A block without a leaf falls away. */
function prepare(root) {
  const leaves = []; let own = [];
  const visit = (block, wrap) => {
    own.push(block); if (block.wrap) { if (!block.wrap.parent && wrap && wrap !== block.wrap && !wrap.isIn(block.wrap)) block.wrap.parent = wrap; wrap = block.wrap; } else if (block.within) wrap = block.within;
    if (block.isLeaf) {
      block.index = leaves.length; block.own = own; block.wraps = []; for (const item of own) { item.head = block; if (item.wrap && !block.wraps.includes(item.wrap)) block.wraps.push(item.wrap); if (item.align && !item.align.head) item.align.head = block; if (item.column) item.column.members.push(block); }
      leaves.push(block); own = []; return true;
    }
    let isFilled = false, order = 0; for (const kid of block.kids) { kid.order = order++; if (visit(kid, wrap)) isFilled = true; } if (!isFilled) own = own.filter(item => item !== block); else if (block.isAlone || block.isPrior || block.chops ) (leaves.at(-1).ends ??= []).push(block); return isFilled;
  };
  visit(root, undefined); return leaves;
}

/** Gives every leaf its breaks and its blanks. margin: the width of a line. start: the column of the first leaf; what is indented and stands below nothing counts from the beginning of its line. A leaf that isFixed keeps those of the text; inset is its column there. tail: the width of the semicolon behind the last one. isIndent: the lines stay as they are, and only what begins one gets its column. */
function arrange(leaves, { margin = 120, start = 0, step = 4, tail = 0, isIndent = false } = {}) {
  if (!leaves.length) return;
  const last = leaves.at(-1), over = leaf => !leaf.isOpen && leaf.at + leaf.size + (leaf === last ? tail : 0) > margin;
  /** The column of a leaf that begins a line. Where it belongs to a column of several lines it stands in that; the first of them stands at least as far to the right as it would alone. */
  const columnOf = leaf => {
    if (!leaf.isPinned) for (const { column, from, lead } of leaf.own) if (column?.width !== undefined) { const at = column.startOf(from) + column.width + lead; return column.members[0] === leaf ? Math.max(ownColumn(leaf), at) : at; } return ownColumn(leaf);
  };
  /** Where the lines below a block that begins with a leaf are counted from. A comment like this one in the first column stays there, but what belongs to its block does not go with it. Where the lines stay as they are, a block that a layout would put on a line of its own counts from the one it stands in. */
  const edgeOf = leaf => isIndent && leaf.index && !leaf.breaks && leaf.gap?.lines ? leaves[lastBreak(leaf)].at : leaf.isPinned && leaf.breaks && leaf.isComment && leaf.text.startsWith('/*') ? leaf.edge ??= unpinned(leaf) : leaf.at;
  const unpinned = leaf => { leaf.isPinned = false; const at = ownColumn(leaf); leaf.isPinned = true; return at; };
  /** Outside of the chosen part the first statement of a block begins before it: the first leaf on the line of that one. The others go on in the column that this line has in the text. */
  const besideFixed = own => { const { parent, indent } = own, isPart = item => item.isListed || item.isComment && item.indent === indent; if (!parent?.head.isFixed || !isPart(own)) return undefined; const first = parent.kids.find(isPart); let at = (first.head ?? first).index; if (first === own || !leaves[at].isFixed) return undefined; while (at > 0 && !leaves[at].breaks) at--; return leaves[at]; };
  const ownColumn = leaf => {
    leaf.aside = 0; if (leaf.isPinned) return leaf.isInset ? leaf.inset : 0; const { own } = leaf;
    for (let at = own.length - 1; at >= 0; at--) { const { align, behind } = own[at]; if (align?.head.index < leaf.index && !(own[at].isBeyond && leaf.lines && leaves[leaf.index - 1].to + 1 + leaf.size <= margin)) return Math.max(0, edgeOf(align.head) + own[at].shift); if (behind) return behind.to; }
    const older = besideFixed(own[0]); if (older) return older.at; let sum = 0, isFar = false; for (let at = own.length - 1; at >= 0; at--) { sum += own[at].indent; if (own[at].isAside) leaf.aside = own[at].indent; if (own[at].isFar) isFar = true; }
    const near = own[0].parent?.head; if (!sum && leaf.isForced && !isFar && !(leaf.isLevel && (near?.breaks || near?.index === 0)) && !(near?.isComment && near.breaks && !near.isPinned)) sum = step;
    for (let block = own[0].parent; block; block = block.parent) {
      const { head, align } = block; if (block.isAnchor && !isFar || head.breaks || head.index === 0 || block.isNear && !isFar && head === near) return Math.max(0, edgeOf(head) - (head.breaks ? head.aside : 0) + sum - (head.index === 0 && !(block.isAnchor && !isFar) ? start : 0));
      if (align?.isBase && head === near && align.head.index < head.index && lastBreak(head) > align.head.index) return Math.max(0, align.head.at + sum); if (block.indent && (block.isCounted || block.parent?.isNest && isUsed(block, leaf))) sum += block.indent;
    }
    return Math.max(0, sum);
  };
  /** The last leaf before this one that begins a line. */
  const lastBreak = leaf => { let at = leaf.index - 1; while (at > 0 && !leaves[at].breaks) at--; return at; };
  /** Whether a part of the same block before this one begins a line: then the indent of this one counts, too, though it stands within a line. */
  const isUsed = ({ parent, order, head: own }, leaf) => { if (parent.head.breaks || lastBreak(leaf) <= parent.head.index) return false; if (parent.isNest === 'all') return !own.breaks && lastBreak(own) > parent.head.index; for (let at = order - 1; at >= 0; at--) { const { head } = parent.kids[at]; if (head?.breaks && head !== parent.head) return true; } return false; };
  const improves = leaf => leaf.at > columnOf(leaf);
  const suits = (wrap, leaf) => wrap.entry < leaf.index || wrap.first || wrap.type === 'needed' && !wrap.isHeld && improves(leaf);
  const toUse = (leaf, candidate) => {
    if (candidate === leaf) return leaf.wraps[0];
    for (const wrap of leaf.wraps) if (suits(wrap, leaf) && (wrap.isActive || wrap.type === 'always' || (wrap.type === 'needed' || wrap.type === 'chop') && over(leaf))) return wrap; return undefined;
  };
  const place = (leaf, before) => { leaf.at = leaf.breaks ? columnOf(leaf) : before.to + leaf.space; if (leaf.breaks) leaf.space = leaf.at; };
  const hasBreak = (first, last) => { if (first.isOpen) return true; for (let at = first.index + 1; at <= last.index; at++) if (leaves[at].breaks && !leaves[at].isQuiet || leaves[at].isOpen) return true; return false; };
  const end = leaf => { leaf.to = leaf.last === undefined ? leaf.at + leaf.size : leaf.last; };
  const [first] = leaves; first.at = first.isFixed ? first.inset : start + first.own.reduce((sum, block) => sum + block.indent, 0); first.breaks = 0; end(first); for (const wrap of first.wraps) wrap.entry = 0;
  if (isIndent) { for (const leaf of leaves.slice(1)) { const before = leaves[leaf.index - 1]; leaf.breaks = leaf.lines; leaf.space = leaf.breaks && leaf.isFixed ? leaf.inset : leaf.breaks ? 0 : leaf.blanks; if (leaf.isFixed) leaf.at = leaf.breaks ? leaf.inset : before.to + leaf.space; else place(leaf, before); end(leaf); } return; }
  /** Whether a member of a column stands in no column, as its block does not begin a line. */
  const isBeside = (leaf, column, { head }, led) => leaf.isPinned || !leaf.breaks && (led || !column.isTable) && !head.breaks && column.members[0] !== leaf && !(leaves[head.index - 1]?.breaks && leaves[head.index - 1].text === ',');
  /** With the last member of a column: the first one that stands more to the left than the others. */
  const shortOf = leaf => { let found; for (const { column } of leaf.own) if (column && column.members.at(-1) === leaf) found = column.members.find(({ reached }) => reached !== column.width && reached !== LONG)?.index ?? found; return found; };
  // candidate: where the line can be broken best if something behind it does not fit. moved: the leaf that a wrap has put at the start of this line.
  let candidate, moved, steps = 0; const limit = leaves.length * 60 + 1000;
  for (let index = 1; index < leaves.length;) {
    const leaf = leaves[index], before = leaves[index - 1], { gap: own } = leaf; let breaks = leaf.lines; if (++steps > limit) candidate = moved = undefined;
    // Outside of the part that is laid out everything stays where it is.
    if (leaf.isFixed) { leaf.breaks = breaks; leaf.space = breaks ? leaf.inset : leaf.blanks; leaf.at = breaks ? leaf.inset : before.to + leaf.space; if (breaks) candidate = moved = undefined; for (const wrap of leaf.wraps) if (wrap.entry < 0) wrap.entry = index; end(leaf); index++;
      // Its place does not count for the columns that it shares with lines of that part. The original looks only at those lines.
      for (const { column } of leaf.own) if (column) leaf.reached = LONG;
      if (steps <= limit) index = shortOf(leaf) ?? index; continue; }
    if (breaks && !own.keep) breaks = own.lines; else if (breaks > own.blank + 1) breaks = own.blank + 1; leaf.breaks = breaks = Math.max(breaks, own.lines, leaf.own.some(block => block.isAlone && (block.isMulti || block.prior?.isMulti)) ? 1 : 0); leaf.space = breaks ? 0 : Math.min(own.max, Math.max(own.min, leaf.lines ? 1 : leaf.blanks)); leaf.at = before.to + leaf.space;
    if (breaks) { moved = undefined; if (!leaf.wraps.length) candidate = undefined; }
    if (leaf.wraps.length) {
      for (const wrap of leaf.wraps) if (wrap.entry < 0) wrap.entry = index; const wrap = toUse(leaf, candidate);
      if (wrap || breaks) {
        if (steps <= limit) {
          if (!breaks && candidate && candidate !== leaf && wrap !== candidate.wraps[0] && wrap.isIn(candidate.wraps[0], leaf) && !wrap.isQuiet && !(candidate.wraps[0].isLoose && wrap.type === 'always')) { ({ index } = candidate); continue; }
          if (wrap?.chopAt && !breaks) { const from = wrap.chopAt; wrap.chopAt = undefined; wrap.isActive = true; if (from !== leaf) { candidate = undefined; ({ index } = from); continue; } }
          if (wrap?.type === 'chop' && over(leaf)) wrap.isActive = true;
          if (!breaks && moved && wrap !== moved.wraps[0] && wrap.isIn(moved.wraps[0], leaf)) { const undone = wrap.type === 'always' ? moved.undone : undefined; if (undone) { moved.undone = undefined; undone.wrap.free.get(moved).delete(undone.leaf.wraps[0]); } wrap.letGo(moved.wraps[0], leaf); leaf.undone = { leaf: moved, wrap }; ({ index } = undone?.leaf ?? moved); moved = undefined; continue; }
        }
        if (!breaks) { leaf.breaks = own.needed || 1; leaf.isQuiet = Boolean(wrap?.isQuiet); moved = leaf; } candidate = undefined;
      } else for (const item of leaf.wraps) if ((item.type === 'needed' || item.type === 'chop') && suits(item, leaf)) { if (!candidate || item === candidate.wraps[0] || !item.isIn(candidate.wraps[0], leaf)) candidate = leaf; if (item.type === 'chop') item.chopAt ??= leaf; }
    }
    if (!leaf.breaks && candidate && over(leaf)) { if (candidate !== leaf) { ({ index } = candidate); continue; } leaf.breaks = own.needed || 1; moved = leaf; candidate = undefined; }
    if (leaf.breaks) { place(leaf, before); if (!breaks && leaf.wraps.length === 0) moved = undefined; }
    // A leaf that has no blank before it and does not get one stays there, but the others stand no more to the left than it. Where the block does not begin a line, there is no column.
    for (const { column, from, lead, led } of leaf.own) if (from?.head && column?.members.length > 1) {
      if (lead) { if (before.breaks || index - from.head.index > 4) { leaf.reached = LONG; continue; } column.reach(leaf, before.at - column.startOf(from)); leaf.reached = column.width; if (!leaf.breaks) { leaf.at = Math.max(before.to, column.startOf(from) + column.width + lead); leaf.space = leaf.at - before.to; } continue; }
      if (isBeside(leaf, column, led ?? from, led)) { leaf.reached = LONG; continue; } const reached = leaf.at - column.startOf(from); if (reached < 0) { leaf.reached = leaf.breaks && column.isTable ? reached : LONG; continue; } if (!leaf.breaks || !(reached <= column.width)) column.reach(leaf, reached); if (reached < column.width && (leaf.space || column.isTable)) { leaf.space += column.width - reached; leaf.at += column.width - reached; }
      leaf.reached = leaf.space || column.isTable ? Math.max(reached, column.width) : LONG;
    }
    end(leaf); index++;
    // What has several lines by now is laid out once more where it would have begun a line then.
    if (leaf.ends && steps <= limit) {
      let again; for (const block of leaf.ends) {
        if (block.isMulti || !hasBreak(block.head, leaf)) continue; block.isMulti = true; const { chops } = block, isChopped = chops?.type === 'chop' && !chops.isActive; if (isChopped) chops.isActive = true; if (isChopped || block.isAlone && !block.head.breaks) again = block.head.index;
      }
      if (again) { index = again; candidate = moved = undefined; continue; }
    }
    // The widest place of a column may come last: the ones before it are laid out once more.
    if (steps <= limit) { const short = shortOf(leaf); if (short !== undefined) { index = short; candidate = moved = undefined; } }
  }
}

/**
 * How many of the blanks at the beginning of each line are an indent, which tabs may stand for: leaf.inset. The others put it below something in the line before, and they stay blanks. A line that began
 * in the text already has only an indent.
 */
function insets(leaves) {
  let line = leaves[0]; line.inset = line.at; const lines = [];
  for (const leaf of leaves) {
    if (leaf.breaks) line = leaf; lines.push(line); if (!leaf.breaks || leaf.isFixed) continue; leaf.inset = leaf.at; if (leaf.lines) continue; const { own } = leaf; let from, sum = 0;
    for (let at = own.length - 1; at >= 0 && !from; at--) { const { align, behind } = own[at]; if (align?.head.index < leaf.index) { from = align.head; sum = Math.max(0, own[at].shift); } else if (behind) from = behind; }
    if (!from) { for (const block of own) sum += block.indent; for (let block = own[0].parent; block && !from; block = block.parent) if (block.isAnchor || block.head.breaks || block.head.index === 0) from = block.head; }
    if (from) leaf.inset = Math.max(0, Math.min(leaf.at, lines[from.index].inset + sum));
  }
}

module.exports = { Align, Block, Column, GAPS, Leaf, Wrap, arrange, gap, insets, prepare };
