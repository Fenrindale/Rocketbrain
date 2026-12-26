'use strict';

const { clauses, elementsOf, partsOf, table, wordsOf } = require('./clauses');
const { listing, spelled } = require('./definitions-options');
const { body, enclosed } = require('./definitions-parts');
const { GAPS } = require('./engine');
const { AS_WRITTEN } = require('./queries');
const { rules: { 'create-type': objects } } = require('./routines-heads');

// CREATE TYPE and DOMAIN, as far as they have no fields: these are laid out like a routine.

const DOMAIN = table('DEFAULT NOT_NULL COLLATE -NULL', { CONSTRAINT: { in: table('', { CHECK: { setting: 'CONSTRAINT_WRAP_2' } }) }, CHECK: {} });
/** RANGE (subtype = float8, …) and the functions of a base type: a line for each. The original does not know SUBTYPE_DIFF, so its value has a line of its own. */
function settings(at, node, box, parts) { const { items } = elementsOf(at) ?? {}; if (items) body(at, box, items, (item, own) => { if (at.is('SUBTYPE_DIFF')) spelled(at, own, item.end); else { own.goesOn = true; wordsOf(at, parts, own, item.end, { indent: at.step }); } }); }

const rules = {
  'create-type'(node, box, at) {
    if (node.fields?.length || node.members?.length || node.isBody) { objects(node, box, at); return; } const { step, dialect } = at, parts = partsOf(node); box.goesOn = true; at.until(box, node.target); at.node(node.target, box, { indent: step });
    if (node.what === 'DOMAIN') { while (at.leaf && !at.has(node.base?.end ?? node.end)) { const kid = parts.of(at, node.end); if (kid) at.node(kid, box, { indent: step }); else at.take(box); } clauses(at, node, box, DOMAIN, { parts }); return; }
    if (at.sign('(') && dialect === 'postgresql') { settings(at, node, box, parts); return; } if (at.is('AS', 'IS')) at.take(box, dialect === 'h2' || dialect === 'hsqldb' ? undefined : { indent: 0 });
    if (node.table) { at.until(box, node.table); at.node(node.table, box); while (at.leaf) if (at.sign('(')) listing(at, node, box, parts); else at.take(box); return; }
    if (at.is('RANGE') && at.after(1)?.text === '(') { at.take(box); settings(at, node, box, parts); return; }
    if (at.is('ENUM')) {
      const own = at.open(box, { indent: step }); own.goesOn = false; at.take(own); if (at.sign('(')) enclosed(at, own, node.labels ?? [], (label, list) => at.node(label, list, { indent: step, gap: AS_WRITTEN })); return;
    }
    if (at.is('TABLE', 'VARRAY', 'VARYING')) { const own = at.open(box, { indent: step }); own.goesOn = true; at.take(own); if (at.sign('(')) { at.take(own, { gap: GAPS.TIGHT }); at.until(own, undefined, undefined, ')'); at.take(own); } wordsOf(at, parts, own, node.end, { indent: step }); return; }
    // AS decimal(12,2) of HSQLDB: the reader does not look at it, but it is a type like that of a column.
    if (dialect === 'hsqldb' || dialect === 'h2') at.rest(box, { indent: step }); wordsOf(at, parts, box, node.end, { indent: step });
  }
};

module.exports = { rules };
