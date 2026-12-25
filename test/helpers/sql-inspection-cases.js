'use strict';

// Cases for the SQL inspections (src/inspections/sql), run by the real parser and model.

const assert = require('node:assert/strict');
const test = require('node:test');
const { INSPECTIONS, SqlModel, inspectSql } = require('../../src/inspections/sql');
const { applied } = require('../../src/inspections/sql/report');

/** The dialects in which the original DataGrip was asked. */
const DIALECTS = ['sqlite', 'mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver', 'h2'];

/** Takes the marks « » out of a code: { text, places: [[start, end]] }. */
function unmarked(code) { const places = [], open = []; let text = ''; for (const part of code.split(/([«»])/u)) if (part === '«') { const place = [text.length]; places.push(place); open.push(place); } else if (part === '»') open.pop().push(text.length); else text += part; return { text, places }; }
/** Puts them back around the places of problems. An empty place shows as «». */
function marked(text, places) { const marks = places.flatMap(([start, end], at) => [[start, 1, at, '«'], [end, start === end ? 2 : 0, -at, '»']]).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]); for (const [at, , , mark] of marks) text = text.slice(0, at) + mark + text.slice(at); return text; }

/**
 * cases: [{ id, dialect, code, name?, shown?, message?, fixes?, options?, catalog? }]. dialect: one, a list, or 'all'. In code the marks « » stand around every place the
 * inspection reports; without a mark it must report nothing. shown: 'unused', 'unknown', 'error', 'warning', 'weak' or 'offered', nothing for the severity of the profile, or a list with one of them for each place.
 * message: a part of the message of the first place. fixes: { 'Name of a fix': the whole text after it }, or the name of the action for one that opens something, for the first
 * place and in the order of the menu. options: as in the profile, { mode: 'ALL' }.
 */
function sqlInspectionCases(title, cases) {
  test(title, async t => {
    for (const item of cases) for (const dialect of item.dialect === 'all' ? DIALECTS : [item.dialect].flat()) await t.test(`${item.id} ${dialect}: ${item.name ?? item.code.replaceAll(/\s+/gu, ' ').trim().slice(0, 90)}`, () => {
      assert.ok(INSPECTIONS[item.id], `${item.id} is no inspection of src/inspections/sql`); const { text } = unmarked(item.code), broken = [];
      const found = inspectSql(text, { dialect, catalog: item.catalog, tools: { [item.id]: { on: true, options: item.options ?? {} } }, log: line => broken.push(line) }); assert.deepEqual(broken, []);
      assert.equal(marked(text, found.map(problem => [problem.start, problem.end])), item.code); assert.deepEqual(found.map(problem => problem.shown), Array.isArray(item.shown) ? item.shown : found.map(() => item.shown));
      for (const problem of found) assert.match(problem.message, /^\S.*\.$/u, 'a message is one sentence'); if (item.message) assert.ok(found[0].message.includes(item.message), found[0].message);
      if (item.fixes) assert.deepEqual(found[0].fixes.map(fix => [fix.name, fix.action ?? applied(text, fix.edits)]), Object.entries(item.fixes));
    });
  });
}

/** The names of a text that the model says nothing has: their places. */
function unknownNames(model) {
  const found = []; for (const node of model.all('name', 'column', 'table', 'star', 'variable', 'field', 'type', 'alter-action')) {
    // Names of what a statement makes are not looked for.
    if (node.kind === 'table' && (node.parent.kind.startsWith('create-') && node.parent.table !== node || node.parent.kind === 'into') || node.ifExists) continue; const said = model.resolve(node); if (said.is === 'unknown') { const { start, end } = node.parts?.[said.part] ?? (node.kind === 'alter-action' ? node.name ?? node.column.name : node.kind === 'field' ? node.name : node.token); found.push([start, end]); }
  } return found.sort((a, b) => a[0] - b[0]);
}
/** cases: [{ dialect, code, name?, catalog? }]. In code the marks « » stand around every name that the model cannot find: a table, a column, an alias, a variable, a type, a field. */
function sqlNameCases(title, cases) {
  test(title, async t => { for (const item of cases) for (const dialect of item.dialect === 'all' ? DIALECTS : [item.dialect].flat()) await t.test(`${dialect}: ${item.name ?? item.code.replaceAll(/\s+/gu, ' ').trim().slice(0, 90)}`, () => {
    const { text } = unmarked(item.code), model = new SqlModel(text, { dialect, catalog: item.catalog }); for (const { tree, start, end } of model.statements) assert.ok(tree, `not understood: ${text.slice(start, end)}`); assert.equal(marked(text, unknownNames(model)), item.code);
  }); });
}

module.exports = { DIALECTS, marked, sqlInspectionCases, sqlNameCases, unmarked };
