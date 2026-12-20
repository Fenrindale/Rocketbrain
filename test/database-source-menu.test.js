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
const text = (rows, viewItem) => shown(rows, viewItem).map(row => row === '-' ? '|' : row.t + (row.s ? '>' : '') + (row.x ? ' ✓' : '')).join('; ');
const sub = (title, viewItem) => text(shown(spec.items, viewItem).find(row => row !== '-' && row.t === title).s, viewItem);
const sqlite = 'rocketbrain.sqliteProfileActive', maria = 'rocketbrain.connectionProfileActive';

test('the menu of a SQLite data source has SQL Scripts and Object Actions and no Introspection Level', () => {
  assert.equal(text(spec.items, sqlite), 'Properties; |; New>; Copy/Paste>; Refresh; Deactivate; |; Rename…; Move>; Set Color>; |; Quick Documentation; Compare Schema Structure; Navigation>; |; '
    + 'SQL Scripts>; Object Actions>; Tools>; Import/Export>; Diagrams>; DDL Mapping>; |; Diagnostics>; |; Remove Data Source…');
  assert.equal(sub('New', sqlite), 'Query Console; Query File…; |; Virtual View; |; Data Source>; Data Source from Cloud Provider>; Data Source Templates; Workspace Data Source; '
    + 'Data Source from File/Folder; Data Source from URL; DDL Data Source; |; Folder; Driver');
  assert.equal(sub('Import/Export', sqlite), 'Import Data from File(s)…; Dump to DDL Data Source');
});

test('the menu of a MariaDB data source keeps Introspection Level, with Auto select marked', () => {
  assert.equal(text(spec.items, maria), 'Properties; |; New>; Copy/Paste>; Refresh; Deactivate; |; Rename…; Move>; Set Color>; |; Quick Documentation; Compare Schema Structure; Navigation>; |; '
    + 'Introspection Level>; |; SQL Scripts>; Object Actions>; Tools>; Import/Export>; Diagrams>; DDL Mapping>; |; Diagnostics>; |; Remove Data Source…');
  assert.match(sub('New', maria), /^Query Console; Query File…; \|; Schema; User; Role; \|; Virtual View; \|; Data Source>/u);
  assert.equal(sub('Introspection Level', maria), 'Auto select ✓; |; Level 1: Names only; Level 2: Skip sources; Level 3: Everything');
  assert.match(sub('Import/Export', maria), /^Dump to DDL Data Source; \|; Export with '.+'…; Restore with 'mysql'…$/u);
});

test('SQL Scripts runs a script on the data source; the rows Rocketbrain cannot do stay off', () => {
  for (const viewItem of [sqlite, maria]) {
    const rows = shown(spec.items, viewItem), scripts = rows.find(row => row !== '-' && row.t === 'SQL Scripts').s, actions = rows.find(row => row !== '-' && row.t === 'Object Actions').s;
    assert.deepEqual(scripts.map(row => row === '-' ? '-' : [row.t, row.k ?? '', row.c ?? '']), [['SQL Generator…', 'Ctrl+Alt+G', ''],
      ['Generate DDL to Clipboard', 'Ctrl+Alt+Shift+G', ''], '-', ['Run SQL Script…', '', 'rocketbrain.sql.runScriptOnSource']]);
    assert.deepEqual(actions, [{ t: 'Truncate…' }]);
  }
});
