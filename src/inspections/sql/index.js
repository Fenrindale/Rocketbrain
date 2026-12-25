'use strict';

const { parseSteps } = require('../../db/syntax');
const { SqlModel } = require('./model');
const { checkFor } = require('./report');

// The inspections of SQL, by the name they have in a profile. Each group file holds { id: { options, dialects, check(check) } }:
//   options: { name in the profile: usual value }      dialects: where the inspection has something to say; without it everywhere
//   check(check): looks at check.model and tells what it finds with check.report(place, message, { shown, fixes }); see report.js. One that takes long is a generator with pauses.
const INSPECTIONS = Object.assign({}, require('./select'), require('./names'), require('./types'), require('./routines'), require('./oracle'));

const told = new Set();
/**
 * What the inspections find in a text: problems in the order of the text, as report.js describes them. tools: { id: { on, options } }, the state of the inspections in the profile;
 * those that are missing or off do not run. Without tools all run, with their usual options. catalog, ansiQuotes, readOnly: see SqlModel. model: one that was made for this very text before.
 * log(text): is told once when an inspection breaks; the others still give their results.
 */
function inspectSql(text, options) { const steps = inspectSteps(text, options); for (;;) { const { done, value } = steps.next(); if (done) return value; } }
/** The same as a generator, which stops wherever somebody may go on typing meanwhile and gives the problems at its end. */
function* inspectSteps(text, { dialect, catalog, ansiQuotes, readOnly, tools, model, log = () => {} } = {}) {
  model ??= new SqlModel(text, { catalog, readOnly, read: yield* parseSteps(text, { dialect, ansiQuotes }) });
  // As the original: plain SQL without a dialect is not inspected.
  if (model.dialect === 'generic') return []; const found = [];
  for (const [id, inspection] of Object.entries(INSPECTIONS)) {
    const tool = tools ? tools[id] : {}; if (!tool || tool.on === false || inspection.dialects && !inspection.dialects.includes(model.dialect)) continue; const own = [];
    try { const steps = inspection.check(checkFor(id, model, { ...inspection.options, ...tool.options }, own)); if (steps) yield* steps; found.push(...own); }
    catch (error) { const line = `${id}: ${error?.stack ?? error}`; if (!told.has(line)) { told.add(line); log(`An inspection could not look at a SQL text. ${line}`); } } yield;
  }
  const isQuiet = found.length ? quietPlaces(model) : undefined; return found.filter(problem => !isQuiet(problem)).sort((a, b) => a.start - b.start || a.end - b.end);
}

const QUIET = /^(?:--|#) noinspection ([\w-]+(?:[ \t]*,[ \t]*[\w-]+)*)[ \t]*$/u;
/**
 * "-- noinspection SqlResolve, SqlUnusedCte" before a statement keeps these inspections quiet in it, "ALL" every one, and "SqlResolveForFile" before the first statement
 * in the whole file. The names stand there without the word Inspection at their end.
 */
function quietPlaces(model) {
  const { text, comments, statements } = model, places = [];
  for (const { start, end } of comments) {
    const names = QUIET.exec(text.slice(start, end).trimEnd())?.[1].split(/[ \t]*,[ \t]*/u); if (!names) continue;
    // Where the next statement begins: other comments and empty lines may stand between.
    let at = end; for (;;) { while (/\s/u.test(text[at] ?? '')) at++; const next = comments.find(comment => comment.start === at); if (!next) break; at = next.end; }
    const statement = statements.findLast(item => item.start <= at), isFirst = !statements.length || end <= statements[0].start;
    if (isFirst) for (const name of names) if (name.endsWith('ForFile')) places.push({ name: name.slice(0, -7), start: 0, end: text.length }); const own = statement && ownPlace(model, statement, at); if (own) for (const name of names) places.push({ name, start: own.start, end: own.end });
  }
  return ({ id, start, end }) => places.some(place => (place.name === 'ALL' || `${place.name}Inspection` === id) && place.start <= start && end <= place.end);
}
/** The statement that begins at an offset: a whole one, or one in the body of a routine. */
function ownPlace(model, statement, at) {
  if (statement.start === at) return statement; let now = statement.tree;
  while (now) { const lists = Object.values(now).filter(Array.isArray), next = model.childrenOf(now).find(child => child.start <= at && at < child.end); if (!next) return undefined; if (next.start === at && ['block', 'branch', 'handler', 'loop', 'if', 'case-statement', 'try'].includes(now.kind) && lists.some(list => list.includes(next))) return next; now = next; } return undefined;
}

module.exports = { INSPECTIONS, SqlModel, inspectSql, inspectSteps };
