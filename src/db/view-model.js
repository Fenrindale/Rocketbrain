'use strict';

// The view of the Create and Modify window, and the statements that make one out of another. The order of the statements and their form were
// observed in DataGrip 2026.3 (_local/qa-0314/m7.txt and m8.txt).

const { viewParts } = require('./mysql-ddl');
const { pieces } = require('./live/sqlite-outline');
const { sqliteName } = require('./live/sqlite-definition');

const text = value => String(value ?? '').trim().replace(/;\s*$/u, '').trimEnd();

/** `sql` is what SHOW CREATE VIEW says. The check option is a part of the text here, so that it can be changed. */
function mysqlView(sql, { dialect = 'mysql' } = {}) {
  const { name, definer, body, check, ...rest } = viewParts(sql, { dialect });
  return { name, definer: definer ?? '', source: body.trim() + (check ? `\nwith ${check} check option` : ''), ...rest };
}

/** `sql` is the text the file holds, `triggers` are those of the view: they go with it and have to be made again. */
function sqliteView({ name, sql, triggers = [] }) {
  const list = pieces(sql);
  let at = list.findIndex(item => item.word === 'VIEW') + 1;
  if (list[at].word === 'IF') at += 3;
  if (list[at + 1]?.text === '.') at += 2;
  let columns = '', next = at + 1;
  if (list[next].text === '(') {
    const end = list.findIndex((item, index) => index > next && item.text === ')');
    columns = sql.slice(list[next].start, list[end].end); next = end + 1;
  }
  return { name, source: text(sql.slice(list[next].end)), columns, triggers };
}

function viewChanges(before, after, { family, label = sqliteName, prefix = '', run = false }) {
  const list = [], title = name => prefix + label(name), source = text(after.source), name = after.name;
  if (family === 'mysql') {
    const write = word => [word, before?.algorithm && `algorithm = ${before.algorithm}`, text(after.definer) && `definer = ${text(after.definer)}`, before?.security && `sql security ${before.security}`, `view ${title(name)}${before?.columns ?? ''} as`].filter(Boolean).join(' ') + `\n${source};`;
    if (!before) return [write('create')];
    if (name !== before.name) list.push(`rename table ${title(before.name)} to ${title(name)};`);
    if (source !== text(before.source) || text(after.definer) !== text(before.definer)) list.push(write('create or replace'));
    return list;
  }
  const make = `create view ${title(name)}${before?.columns ?? ''} as\n${source};`;
  if (!before) return [make];
  if (name === before.name && source === text(before.source)) return [];
  list.push(`drop view ${title(before.name)};`, make, ...before.triggers.map(trigger => `${text(name === before.name ? trigger.sql : on(trigger.sql, name))};`));
  return run ? ['begin immediate;', ...list, 'commit;'] : list;
}
/** The text of a trigger for a view that has another name now. */
function on(sql, name) {
  const list = pieces(sql), start = list.findIndex(item => item.word === 'TRIGGER'), at = list.findIndex((item, index) => index > start + 1 && item.word === 'ON') + 1;
  const item = list[list[at + 1]?.text === '.' ? at + 2 : at];
  return sql.slice(0, item.start) + sqliteName(name) + sql.slice(item.end);
}

module.exports = { mysqlView, sqliteView, viewChanges };
