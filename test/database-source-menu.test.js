'use strict';

// The context menu of a data source in Database Explorer follows its engine, as DataGrip 2026.3 showed on 2026-12-20
// (docs/desktop-04280-data-source-menu-by-engine.md): SQLite has no Introspection Level, both have SQL Scripts and Object Actions.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8');
const line = source.split('\n').find(text => text.startsWith('export const datagripContextMenuSpec'));
const spec = JSON.parse(line.slice(line.indexOf('= [') + 2, line.lastIndexOf(']') + 1)).find(menu => menu.place === 'database-data-source');

// A row shows where its condition holds for the row of Database Explorer; an empty section leaves no line, as in Code OSS menus.
const holds = (condition, viewItem) => {
  if (!condition) return true;
  const found = /^(!\()?viewItem =~ \/(.+)\/\)?$/u.exec(condition);
  assert(found, condition);
  return new RegExp(found[2], 'u').test(viewItem) !== Boolean(found[1]);
};
const shown = (rows, viewItem) => {
  const out = [];
  for (const row of rows) {
    if (row === '-') { if (out.length && out.at(-1) !== '-') out.push('-'); continue; }
    if (holds(row.w, viewItem)) out.push(row);
  }
  if (out.at(-1) === '-') out.pop();
  return out;
};
// A level of Introspection Level has its mark by the context key that the row brings.
const marked = (condition, level) => condition.split(' || ').some(one => one === '!rocketbrain.introspectionLevel' ? level === undefined : new RegExp(/^rocketbrain\.introspectionLevel =~ \/(.+)\/$/u.exec(one)[1], 'u').test(level ?? ''));
const text = (rows, viewItem, level) => shown(rows, viewItem).map(row => row === '-' ? '|' : row.t + (row.s ? '>' : '') + (row.x || row.on && marked(row.on, level) ? ' ✓' : '')).join('; ');
const sub = (title, viewItem, level) => text(shown(spec.items, viewItem).find(row => row !== '-' && row.t === title).s, viewItem, level);
const sqlite = 'rocketbrain.sqliteProfileActive', maria = 'rocketbrain.connectionProfileActive';

test('the menu of a SQLite data source has SQL Scripts and Object Actions and no Introspection Level', () => {
  assert.equal(text(spec.items, sqlite), 'Properties; |; New>; Copy/Paste>; Refresh; Deactivate; |; Rename…; Move>; Set Color>; |; Quick Documentation; Compare Schema Structure; Navigation>; |; '
    + 'SQL Scripts>; Object Actions>; Tools>; Import/Export>; Diagrams>; DDL Mapping>; |; Diagnostics>; |; Remove Data Source…');
  assert.equal(sub('New', sqlite), 'Query Console; Query File…; |; Virtual View; |; Data Source>; Data Source from Cloud Provider>; Data Source Templates; Workspace Data Source; '
    + 'Data Source from File/Folder; Data Source from URL; DDL Data Source; |; Folder; Driver');
  assert.equal(sub('Import/Export', sqlite), 'Import Data from File(s)…; Dump to DDL Data Source');
});

test('the menu of a MariaDB data source keeps Introspection Level, with the mark at what was set', () => {
  assert.equal(text(spec.items, maria), 'Properties; |; New>; Copy/Paste>; Refresh; Deactivate; |; Rename…; Move>; Set Color>; |; Quick Documentation; Compare Schema Structure; Navigation>; |; '
    + 'Introspection Level>; |; SQL Scripts>; Object Actions>; Tools>; Import/Export>; Diagrams>; DDL Mapping>; |; Diagnostics>; |; Remove Data Source…');
  assert.match(sub('New', maria), /^Query Console; Query File…; \|; Schema; User; Role; \|; Virtual View; \|; Data Source>/u);
  assert.equal(sub('Introspection Level', maria), 'Auto select ✓; |; Level 1: Names only; Level 2: Skip sources; Level 3: Everything');
  assert.equal(sub('Introspection Level', maria, '0.0.2'), 'Auto select ✓; |; Level 1: Names only; Level 2: Skip sources; Level 3: Everything');
  assert.equal(sub('Introspection Level', maria, '1.0.2'), 'Auto select; |; Level 1: Names only ✓; Level 2: Skip sources; Level 3: Everything');
  for (const row of shown(spec.items, maria).find(row => row.t === 'Introspection Level').s) if (row !== '-') assert.deepEqual([row.c, row.a], ['rocketbrain.connections.introspectionLevel', Number(/\d/u.exec(row.t)?.[0] ?? 0)]);
  assert.match(sub('Import/Export', maria), /^Dump to DDL Data Source; \|; Export with '.+'…; Restore with 'mysql'…$/u);
});

test('SQL Scripts runs a script on the data source; the rows Rocketbrain cannot do stay off', () => {
  for (const viewItem of [sqlite, maria]) {
    const rows = shown(spec.items, viewItem), scripts = rows.find(row => row !== '-' && row.t === 'SQL Scripts').s, actions = rows.find(row => row !== '-' && row.t === 'Object Actions').s;
    assert.deepEqual(scripts.map(row => row === '-' ? '-' : [row.t, row.k ?? '', row.c ?? '']), [['SQL Generator…', 'Ctrl+Alt+G', ''],
      ['Generate DDL to Clipboard', 'Ctrl+Alt+Shift+G', 'rocketbrain.db.explorer.copyDdl'], '-', ['Run SQL Script…', '', 'rocketbrain.sql.runScriptOnSource']]);
    assert.deepEqual(actions, [{ t: 'Truncate…' }]);
  }
});

test('a row is on for the data sources whose key does something, and off for one that was never read', () => {
  const never = 'rocketbrain.connectionProfile', inside = (...titles) => { let rows = spec.items, found; for (const title of titles) { found = rows.find(row => row.t === title); rows = found.s; } return found; };
  const isOn = ({ c, e }, viewItem) => Boolean(c) && (!e || (/ == /u.test(e) ? e === `viewItem == ${viewItem}` : holds(e, viewItem)));
  for (const [titles, wanted] of [[['Quick Documentation'], [true, true, false]], [['SQL Scripts', 'Generate DDL to Clipboard'], [false, true, false]], [['Tools', 'Add Bookmark'], [true, true, true]]]) assert.deepEqual([sqlite, maria, never].map(viewItem => isOn(inside(...titles), viewItem)), wanted, titles.at(-1));
  assert.deepEqual([inside('Tools', 'Add Bookmark').c, inside('Tools', 'Add Bookmark').k], ['rocketbrain.db.tree.key.bookmark', 'F11']);
});
