'use strict';

const { CLOSED, FOR, Flow, OPEN, isCutShort, placeWithLabels, visitCursors } = require('./routines-flow');

// Inspections of routines: procedures, functions, triggers and blocks, their variables, cursors and the way through their statements.

/** The procedures and functions whose statements can be read. A body of PostgreSQL in plain quotes is left alone, as in the original, and one with $IF, of which the way through is not told. */
const routinesOf = model => model.all('create-routine').filter(({ body, what }) => body?.kind === 'block' && what !== 'EVENT' && body.token?.quote !== "'" && !isCutShort(model, body) && !model.hasBranches(body));
const flows = new WeakMap();
/** The flow of a routine. Three inspections ask for it, so it is kept with the tree. */
function flowOf(model, routine) { let found = flows.get(routine); if (!found) flows.set(routine, found = new Flow(model, routine)); return found; }

/** Those with procedures that can be read; the others have none, or in other languages. */
const PROCEDURAL = ['mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver'];

const SqlGotoInspection = {
  options: { mode: 'LOOP_AND_BACKWARD' }, dialects: ['sqlserver', 'oracle'],
  check({ model, option, report }) {
    const mode = option('mode'), all = mode === 'ALL';
    for (const node of model.all('goto')) {
      // A label that does not exist is the matter of another inspection.
      const label = model.labelOf(node); if (!label) continue; const leaves = model.ancestor(node, 'loop') !== undefined, place = placeWithLabels(model, node), isBack = label.start < place[0], name = model.textOf(node.label);
      if (leaves && (all || mode.startsWith('LOOP'))) report(place, `GOTO ${name} jumps out of a loop.`); if (isBack && (all || mode.endsWith('BACKWARD'))) report(place, `GOTO ${name} jumps back.`); if (all && !leaves && !isBack) report(place, `GOTO ${name} jumps over the statements between.`);
    }
  }
};

const SqlUnreachableCodeInspection = {
  dialects: PROCEDURAL,
  check({ model, report }) {
    const isServer = model.dialect === 'sqlserver', tell = place => report(place, 'No way through the routine leads here.', { shown: 'unused' });
    // Of RETURN NEXT and RETURN QUERY the original marks what they return alone, without parentheses around a query.
    const returned = ({ dynamic, query, value }) => { while (query?.body?.kind === 'group' && query.end === query.body.end) ({ query } = query.body); return dynamic?.value ?? query ?? value; };
    // IF and WHILE of SQL Server hold the semicolons behind the statement they govern.
    const placeOf = node => { if (!isServer) return model.isPostgres && node.kind === 'return' && node.word ? returned(node) : node; if (node.kind === 'cursor-definition' && node.name) return [node.name.start, node.end]; let { end } = node; if (node.kind === 'if' || node.kind === 'loop') for (let next; (next = model.tokens[model.tokenAt(end)])?.kind === 'symbol' && next.value === ';';) ({ end } = next); return [node.start, end]; };
    for (const routine of routinesOf(model)) {
      const around = routine.isLocal ? undefined : routine.parent && model.ancestor(routine, 'create-routine'); if (around && flowOf(model, around).isDead(routine)) continue;
      const flow = flowOf(model, routine); if (flow.mayJump) continue; const inList = list => {
        // Elsewhere a label belongs to the statement behind it. PL/pgSQL has them for loops and blocks only, and before others nothing is told.
        let label; for (const node of list) { if (node.kind === 'label' && !isServer) { label ??= node; continue; } if (node.kind === 'declare') { for (const variable of node.variables) if (flow.isDead(variable)) tell(variable); } else if (flow.isDead(node) && node.kind !== 'handler') {
          const place = label ? !model.isPostgres || node.kind === 'loop' || node.kind === 'block' ? [label.start, node.end] : undefined : placeOf(node); if (place && node.kind !== 'unknown') tell(place);
        } else inside(node); label = undefined; }
      }, inside = node => {
        switch (node.kind) {
          case 'block': inList(node.body); for (const handler of node.handlers) inList(handler.body); break; case 'handler': inList(node.body); break; case 'try': inList(node.body); inList(node.handler.body); break;
          case 'if': case 'case-statement': for (const branch of node.branches) inList(branch.body); if (node.otherwise) inList(node.otherwise); break;
          case 'loop': if (FOR.has(node.type)) break; inList(node.body); if (node.type === 'REPEAT' && flow.isDead(node.condition)) tell(node.condition); break; default:
        }
      }; inside(routine.body);
    }
  }
};

const SqlMissingReturnInspection = {
  dialects: ['oracle'],
  check({ model, report }) {
    const lastToken = node => { const { tokens } = model; let at = model.tokenAt(node.end - 1); while (tokens[at].start >= node.end) at--; return tokens[at]; }, firstToken = node => model.tokens[model.tokenAt(node.start)];
    // Where a block ends: before its handlers, or at the END or the name behind it.
    const endOf = node => { switch (node.kind) { case 'block': return node.handlers.length ? node.exceptionToken : lastToken(node); case 'loop': return lastToken(node); case 'if': case 'case-statement': return firstToken(node); default: return node; } };
    // Functions in packages and in other routines are not looked at.
    for (const routine of routinesOf(model)) if (routine.what === 'FUNCTION' && !routine.parent) {
      const flow = flowOf(model, routine), regions = new Set(flow.end.before.filter(({ isReached, node }) => isReached && (node.kind !== 'return' || node.word)).map(step => step.region)), name = model.textOf(routine.target); if (flow.isUnsure || flow.mayJump) continue;
      // Of a handler without statements the original says nothing, and where one ends that is not understood nobody knows.
      for (const region of regions) if (region) { const last = region.body.at(-1), label = region.body.at(-2); if (last && last.kind !== 'unknown') report(label?.kind === 'label' ? label : endOf(last), `${name} can end here without a RETURN: this handler gives no value.`); } else report(endOf(routine.body), `${name} can end here without a RETURN.`);
    }
  }
};

const SqlIllegalCursorStateInspection = {
  dialects: PROCEDURAL,
  check({ model, report }) {
    const uses = model.all('open', 'fetch', 'close'); if (!uses.length) return; const busy = new Set(uses.map(node => model.ancestor(node, 'create-routine')));
    // The original also knows a cursor that SQL Server declares only later in the routine.
    const later = model.dialect === 'sqlserver' ? model.all('cursor-definition') : [], cursorOf = node => { const { cursor } = node; if (cursor.kind !== 'name') return model.resolve(cursor).definition; if (cursor.parts.length > 1) return undefined; return model.resolve(cursor).definition ?? later.find(item => item.name && model.same(item.name, cursor.parts[0]) && model.ancestor(item, 'create-routine') === model.ancestor(node, 'create-routine')); };
    for (const routine of routinesOf(model)) {
      if (!busy.has(routine) || model.ancestor(routine, 'create-routine')) continue;
      const flow = flowOf(model, routine); if (flow.isUnsure) continue;
      visitCursors(flow, cursorOf, (node, state) => {
        const place = node.cursor, name = model.textOf(place); if (node.kind === 'open') { if (state & OPEN) report(place, `${name} may still be open here.`, { shown: 'warning' }); } else if (state & CLOSED) report(place, `${name} may not be open here.`, { shown: 'warning' });
      });
    }
  }
};

module.exports = { ...require('./routines-effects'), ...require('./routines-mysql'), ...require('./routines-triggers'), ...require('./routines-variables'), SqlGotoInspection, SqlIllegalCursorStateInspection, SqlMissingReturnInspection, SqlUnreachableCodeInspection };
