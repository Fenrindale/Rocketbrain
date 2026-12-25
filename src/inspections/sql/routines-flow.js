'use strict';

// The way through the statements of a procedure or a function: what can be reached, where the end is reached, and in which state a cursor is at each place.
// The graph is the one of the original DataGrip, also where that knows less than a server does:
//   A FOR loop is one step, whatever stands in it.      No condition is evaluated.      LEAVE and EXIT with the label of a block do nothing.
//   RAISE and RESIGNAL alone leave only in a handler, RAISERROR only with a written severity above 10. EXEC, CALL of MySQL and a weaker RAISERROR are no steps.
//   GOTO in Oracle finds no label before OPEN, FETCH, CLOSE and RAISE, and arrives behind a SELECT that has the label.
//   A handler begins by itself and is a region of its own: it does not reach what stands behind its block.

const FOR = new Set(['FOR', 'FOREACH', 'FORALL']), QUIET = new Set(['DEBUG', 'LOG', 'INFO', 'NOTICE', 'WARNING']), LOST = new Set(['open', 'fetch', 'close', 'raise']), MOVES = new Set(['RETURN', 'RAISE', 'EXIT', 'LEAVE', 'BREAK', 'GOTO', 'LOOP', 'WHILE', 'OPEN', 'FETCH', 'CLOSE', 'EXCEPTION']), JUMPS = ['GOTO', 'EXIT', 'LEAVE', 'BREAK', 'CONTINUE', 'ITERATE', 'LOOP', 'IF', 'ELSIF', 'ELSEIF', 'ELSE', 'WHILE', 'WHEN', 'FOR', 'UNTIL', 'PROCEDURE', 'FUNCTION', '<<'];
// What stands only in a block, so that a script with it as an unknown statement has lost the BEGIN.
const INNER = new Set(['END', 'DECLARE', 'IF', 'ELSE', 'ELSIF', 'ELSEIF', 'CASE', 'WHEN', 'LOOP', 'WHILE', 'REPEAT', 'UNTIL', 'FOR', 'LEAVE', 'ITERATE', 'EXIT', 'OPEN', 'FETCH', 'CLOSE', 'RETURN', 'EXCEPTION', 'BEGIN', 'PROCEDURE', 'FUNCTION', 'PRAGMA']);
const ROUTINES = new Set(['PROCEDURE', 'FUNCTION', 'TRIGGER', 'PACKAGE']);

/** One step. before: the steps that lead to it, in the order in which the original looks at them; next: those it leads to. region: the handler around it. isReached: from the start of its region. */
class Step {
  constructor(node, region) { this.node = node; this.region = region; this.before = []; this.next = []; this.isReached = false; }
}

/** The steps of a create-routine node with a body. steps: the step of each statement; start and end: the first one, and one behind the last. isUnsure: something that is not understood may go elsewhere or use a cursor; mayJump: it may lead to what seems to be dead code, as a condition or a label does. */
class Flow {
  #model; #region; #loops = []; #labels = new Map(); #jumps = []; #returns = []; #handlers = [];
  constructor(model, routine) {
    this.#model = model; this.steps = new Map(); const own = (...kinds) => model.all(...kinds).filter(node => node.start >= routine.start && node.end <= routine.end && model.ancestor(node, 'create-routine') === routine), hidden = new Set(own('unknown').flatMap(node => node.hidden.map(({ upper, value }) => upper || value)));
    // Without the semicolon behind it a START TRANSACTION takes the OPEN of the next line for a part of itself.
    const takesMore = node => { for (let at = model.tokenAt(node.start) + 1; model.tokens[at]?.start < node.end; at++) if (MOVES.has(model.tokens[at].upper)) return true; return false; };
    this.isUnsure = routine.body.declarations.some(node => node.kind === 'unknown') || [...hidden].some(word => MOVES.has(word)) || own('other', 'transaction').some(takesMore); this.mayJump = JUMPS.some(word => hidden.has(word)); this.end = new Step(routine); const last = this.#block(routine.body, []); this.start = this.steps.get(routine.body); this.#join([...this.#returns, ...last], this.end);
    for (const [step, label] of this.#jumps) this.#jump(step, this.#labels.get(label)); for (const first of [this.start, ...this.#handlers]) this.#reach(first);
  }
  /** Whether a statement is dead code. What is no step, such as EXEC, never is. */
  isDead(node) { return this.steps.get(node)?.isReached === false; }

  #step(node, before) { const step = new Step(node, this.#region); this.steps.set(node, step); this.#join(before, step); return step; }
  #join(before, step) { for (const other of before) { step.before.push(other); other.next.push(step); } }
  /** Reads statements that follow one another. before: the steps that lead to the first of them. Gives those that go on behind the last, as all readers below. */
  #list(list, before) {
    let labels = [], behind = []; const isOracle = this.#model.dialect === 'oracle';
    for (const [at, node] of list.entries()) {
      if (node.kind !== 'label') { before = this.#statement(node, before, labels); for (const label of behind) before = this.#label(label, before); if (labels.length) { labels = []; behind = []; } continue; }
      labels.push(node.name); const { kind } = isOracle && list.slice(at + 1).find(other => other.kind !== 'label') || node;
      if (kind === 'query' || kind === 'select') behind.push(node); else if (LOST.has(kind)) before = [this.#step(node, before)]; else before = this.#label(node, before);
    }
    return before;
  }
  #label(node, before) { const step = this.#step(node, before); this.#labels.set(node, step); return [step]; }
  #block(node, before) { const last = this.#list(node.body, [this.#step(node, before)]); return [...last, ...node.handlers.flatMap(handler => this.#handler(handler))]; }
  #handler(node) { const around = this.#region; this.#region = node; const first = this.#step(node, []); this.#handlers.push(first); const last = this.#list(node.body, [first]); this.#region = around; return last; }

  #statement(node, before, labels) {
    switch (node.kind) {
      case 'block': return this.#block(node, before); case 'handler': this.#handler(node); return before; case 'declare': for (const variable of node.variables) before = [this.#step(variable, before)]; return before;
      case 'if': case 'case-statement': {
        let test = this.#step(node, before); const last = []; for (const branch of node.branches) { if (node.kind !== 'if' || branch !== node.branches[0]) test = this.#step(branch, [test]); last.push(...this.#list(branch.body, [test])); }
        return [...last, ...node.otherwise ? this.#list(node.otherwise, [test]) : [test]];
      }
      case 'try': { const first = this.#step(node, before), last = this.#list(node.body, [first]); return [...last, ...this.#list(node.handler.body, [first])]; }
      case 'loop': return this.#loop(node, before, labels);
      case 'leave': case 'iterate': { const step = this.#step(node, before), loop = this.#loopOf(node.label); if (!loop) return [step]; loop[node.kind === 'leave' ? 'exits' : 'again'].push(step); return node.when ? [step] : []; }
      // RETURN NEXT, RETURN QUERY and PIPE ROW go on.
      case 'return': { const step = this.#step(node, before); if (node.word) return [step]; this.#returns.push(step); return []; }
      case 'goto': { const step = this.#step(node, before), label = this.#model.dialect === 'oracle' || this.#model.dialect === 'sqlserver' ? this.#model.labelOf(node) : undefined; if (!label) return [step]; this.#jumps.push([step, label]); return []; }
      case 'raise': return this.#raise(node, before); case 'execute': return before; case 'call-statement': return this.#model.isMysql ? before : [this.#step(node, before)];
      default: return [this.#step(node, before)];
    }
  }
  #loop(node, before, labels) {
    const first = this.#step(node, before); if (FOR.has(node.type)) return [first]; const own = { labels: node.label ? [node.label] : labels, exits: [], again: [] }; this.#loops.push(own); const last = this.#list(node.body, [first]); this.#loops.pop();
    // UNTIL is a step behind the statements, but ITERATE goes past it to the first one.
    if (node.type === 'REPEAT') { const test = this.#step(node.condition, last); this.#join([...own.again, test], first); return [...own.exits, test]; } this.#join([...own.again, ...last], first); return node.type === 'WHILE' ? [first, ...own.exits] : own.exits;
  }
  /** The loop that LEAVE, EXIT, BREAK and the like mean: the nearest, or the one with the label. */
  #loopOf(label) { return this.#loops.findLast(loop => !label || loop.labels.some(name => this.#model.same(name, label))); }
  #raise(node, before) {
    if (node.word === 'RAISERROR') { const severity = node.items[1]; if (severity?.kind !== 'number' || !(Number(severity.token.value) > 10)) return before; } const step = this.#step(node, before);
    const goesOn = node.word === 'ASSERT' || QUIET.has(node.level) || !this.#region && node.end === node.token.end && (node.word === 'RAISE' || node.word === 'RESIGNAL'); return goesOn ? [step] : [];
  }
  /** GOTO: a jump from before the label comes ahead of what stands before the label. */
  #jump(step, target) {
    if (!target) return; step.next.push(target); if (step.node.start > target.node.start) { target.before.push(step); return; }
    const at = target.before.findIndex(other => other.node.kind !== 'goto'); target.before.splice(at < 0 ? target.before.length : at, 0, step);
  }
  #reach(first) { const left = [first]; while (left.length) { const step = left.pop(); if (step.isReached || step.region !== first.region) continue; step.isReached = true; left.push(...step.next); } }
}

const OPEN = 1, CLOSED = 2;
/**
 * Looks at every OPEN, FETCH and CLOSE of a cursor: visit(node, state) gets the states the cursor may have before it, OPEN | CLOSED. cursorOf(node): what tells one cursor from another, or undefined.
 * The original goes backwards from the end of the routine and looks at each step once. A step on the way to itself tells nothing, and so do those that no way leads to from the start; they are
 * not visited. A cursor nothing is known of counts as closed for the statement that needs it, and the steps right before that keep it in mind; where other ways join it is left out.
 */
function visitCursors(flow, cursorOf, visit) {
  const known = new Map(), left = [{ step: flow.end, at: 0 }]; known.set(flow.end, undefined);
  while (left.length) {
    const frame = left.at(-1), { step } = frame; if (frame.at < step.before.length) { const other = step.before[frame.at++]; if (!known.has(other)) { known.set(other, undefined); left.push({ step: other, at: 0 }); } continue; }
    left.pop(); if (step === flow.start) { known.set(step, new Map()); continue; } const ways = step.before.map(other => known.get(other)).filter(Boolean); if (!ways.length) continue;
    const { node } = step, cursor = node.kind === 'open' || node.kind === 'fetch' || node.kind === 'close' ? cursorOf(node) : undefined; if (cursor) { let state = 0; for (const way of ways) { if (!way.has(cursor)) way.set(cursor, CLOSED); state |= way.get(cursor); } visit(node, state); }
    const joined = new Map(); for (const way of ways) for (const [key, state] of way) joined.set(key, (joined.get(key) ?? 0) | state); if (cursor) joined.set(cursor, node.kind === 'close' ? CLOSED : OPEN); known.set(step, joined);
  }
}

const shortened = new WeakMap(), lengthened = new WeakMap();
/** Whether a routine runs on into the next one, because its END or a semicolon before it is lost: a CREATE of another stands in it. In SQL Server it is GO that is lost, and all up to the next one is the body indeed. */
function runsOn(model, node) {
  const { tree, from, to } = model.statementOf(node); if (!tree || model.dialect === 'sqlserver') return false; let found = lengthened.get(tree); if (found !== undefined) return found;
  found = false; for (let at = from + 1; at < to && !found; at++) if (model.tokens[at].upper === 'CREATE') for (let next = at + 1; next < to && next < at + 9 && !found && !['(', ';'].includes(model.tokens[next].value); next++) found = ROUTINES.has(model.tokens[next].upper);
  lengthened.set(tree, found); return found;
}
/**
 * Whether a routine or a block ends too early for us: an END that nothing begins, or another statement of a block that is not understood, stands between it and the next definition. Something in it
 * is half typed then, or a semicolon is missing, and the statements behind it are its own.
 */
function isCutShort(model, node) {
  let found = shortened.get(model); if (!found) {
    const { statements, tokens } = model; shortened.set(model, found = new Set()); let isShort = false;
    for (let at = statements.length - 1; at >= 0; at--) {
      const now = statements[at], next = statements[at + 1], first = next && tokens[next.from]; let isApart = !next || first.upper === 'CREATE' || first.upper === 'ALTER'; if (!isApart) for (let i = now.to; i < next.from; i++) isApart ||= tokens[i].kind === 'end';
      isShort = !isApart && (isShort || !next.tree && INNER.has(first.upper)); if (isShort) found.add(now);
    }
  }
  // A function of SQL Server with statements but no BEGIN has lost it, and a procedure without any has still to get them.
  const routine = model.dialect === 'sqlserver' ? model.routineAround(node) ?? node : undefined, body = routine?.kind === 'create-routine' ? routine.body : undefined; if (body?.isBare && (routine.what === 'FUNCTION' ? !['block', 'return'].includes(body.body[0]?.kind) : !body.body.length)) return true;
  return found.has(model.statementOf(node)) || runsOn(model, node);
}

/** The place of a statement: in Oracle the labels before it are a part of it. */
function placeWithLabels(model, node) {
  let { start } = node; const list = model.dialect === 'oracle' && listAround(node); if (list) for (let at = list.indexOf(node) - 1; list[at]?.kind === 'label'; at--) ({ start } = list[at]); return [start, node.end];
}
function listAround(node) { const { parent } = node; return [parent?.body, parent?.otherwise].find(list => Array.isArray(list) && list.includes(node)); }

module.exports = { CLOSED, FOR, Flow, OPEN, isCutShort, placeWithLabels, runsOn, visitCursors };
