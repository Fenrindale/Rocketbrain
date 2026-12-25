'use strict';

const { placeWithLabels, runsOn } = require('./routines-flow');

// Inspections of triggers: rows that the event of the trigger does not have, and the end of a transaction that is not the trigger's own.

const FIRES = { INSERT: 'OLD', DELETE: 'NEW' }, TABLES = { OLD: 'deleted', NEW: 'inserted' };

const SqlTriggerTransitionInspection = {
  dialects: ['sqlite', 'mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver'],
  check({ model, dialect, report }) {
    const isServer = dialect === 'sqlserver', isOracle = dialect === 'oracle';
    for (const trigger of model.all('create-trigger')) {
      const { events, renamed = {}, table } = trigger, missing = events.length === 1 && FIRES[events[0]]; if (!table || !missing || trigger.isNested || runsOn(model, trigger)) continue;
      const other = renamed[missing === 'OLD' ? 'NEW' : 'OLD'], own = renamed[missing], standard = model.keyOf(isOracle ? missing : isServer ? TABLES[missing] : missing.toLowerCase()), key = isOracle && own ? model.key(own.name) : standard;
      // NEW AS old changes what the names mean; the original says nothing then.
      if (other && model.key(other.name) === standard) continue;
      const tell = place => report(place, `${events[0]} has no ${missing === 'OLD' ? 'old' : 'new'} row: ${model.textOf(place)} is empty here.`, { shown: 'warning' }); if (own) tell(own.word);
      // An alias or a variable with the same name hides it.
      const isHidden = node => isOracle && model.variable(node, key) !== undefined || model.levels(node).some(({ relations }) => relations.some(relation => relation.key === key && (relation.alias && relation.source !== 'row' || relation.source === 'cte')));
      // In SQL Server an alias farther left in the same FROM takes the name, too.
      const isTaken = node => { const from = model.ancestor(node, 'from'); return Boolean(from) && model.relationsIn(from).some(({ alias, node: other }) => alias && other.start < node.start && model.key(alias) === key); };
      const isRow = node => node?.kind === 'table' && node.parts.length === 1 && model.key(node.parts[0]) === key && (isServer ? model.relationOf(node).source === 'row' && !isHidden(node) && !isTaken(node) : model.relationOf(node).source !== 'cte');
      model.walk(trigger, node => {
        if (node === trigger.target || node === table) return false; const [first] = node.parts ?? []; if (!first) { if (isOracle && node.kind === 'parameter' && !isIn(trigger.condition, node) && colonKey(model, node.token) === key && !isHidden(node)) tell(node); return true; }
        if (node.kind === 'table') { if (!isOracle && isRow(node)) tell(first); return true; } if (node.kind !== 'name' && node.kind !== 'star') return true;
        if (first.kind === 'parameter') { if (isOracle && !isIn(trigger.condition, node) && colonKey(model, first) === key && !isHidden(node)) tell(first); return true; }
        const { is, relation } = model.resolve(node), isNamed = model.key(first) === key;
        if (isNamed ? node.parts.length === 1 && node.kind === 'name' ? !['column', 'alias', 'variable'].includes(is) : !isHidden(node) : isServer && node.parts.length + (node.kind === 'star') > 1 && isRow(relation?.node)) tell(first);
        return true;
      });
    }
  }
};
const isIn = (outer, node) => outer !== undefined && node.start >= outer.start && node.end <= outer.end;
/** The name in :old, as a key. */
const colonKey = (model, token) => model.keyOf(token.value.slice(1).toUpperCase());

const SqlTransactionStatementInTriggerInspection = {
  dialects: ['mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver'],
  check({ model, dialect, report }) {
    for (const node of model.all('transaction')) {
      if (node.word !== 'COMMIT' && node.word !== 'ROLLBACK') continue; const trigger = model.ancestor(node, 'create-trigger'), routine = trigger ? undefined : model.isPostgres && model.ancestor(node, 'create-routine');
      if (trigger ? trigger.isAlter : !(routine && routine.body.token?.quote !== "'" && isTrigger(routine.returns)) || dialect === 'oracle') continue; if (dialect === 'oracle' && isAutonomous(model, node)) continue;
      report(placeWithLabels(model, node), `${node.word} in a trigger: the transaction belongs to the statement that fired it.`);
    }
  }
};
const isTrigger = type => /^(?:EVENT_)?TRIGGER$/u.test(type?.parts?.at(-1).upper ?? '');

const isPragma = (model, node) => node.kind === 'other' && node.word === 'PRAGMA' && /^pragma\s+autonomous_transaction$/iu.test(model.textOf(node)), isOwn = (model, block) => block?.kind === 'block' && block.declarations.some(node => isPragma(model, node));
/** Whether PRAGMA AUTONOMOUS_TRANSACTION covers a place. As the original has it, that of a block or a routine also counts for its neighbours: all that are declared with it, and the blocks behind it. */
function isAutonomous(model, node) {
  for (let child = model.ancestor(node, 'block'), up; child; child = up) {
    if (isOwn(model, child)) return true; if (child.kind === 'block' && !child.declareToken && child.declarations.some(item => isOwn(model, item.body))) return true; up = child.parent; if (!up || up.kind === 'create-trigger') return false;
    if (up.kind === 'block') { if (up.declarations.includes(child)) { if (up.declarations.some(item => isOwn(model, item.body))) return true; } else if (up.body.slice(0, Math.max(0, up.body.indexOf(child))).some(item => isOwn(model, item))) return true; }
  }
  return false;
}

module.exports = { SqlTransactionStatementInTriggerInspection, SqlTriggerTransitionInspection };
