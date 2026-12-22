'use strict';

const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { buildSync } = require('esbuild');
const recorded = require('./fixtures/database-tree-menus.json');

const bundle = file => {
  const code = buildSync({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', file)], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vs/*'] }).outputFiles[0].text, module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, require);
  return module.exports;
};
const { databaseTreeMenus } = bundle('rocketbrainDatabaseTreeMenu.ts');
const sources = ['Data Source>', 'Data Source from Cloud Provider>', 'Data Source Templates', 'Workspace Data Source', 'Data Source from File/Folder', 'Data Source from URL', 'DDL Data Source']
  .map(t => t.endsWith('>') ? { t: t.slice(0, -1), s: ['-'] } : { t });
const menus = new Map(databaseTreeMenus(sources).map(menu => [menu.place.replace(/^database-/u, '').replace('-', '.'), menu]));
// What is off in the original is off here. More rows are off here, so `~` is compared in that direction only.
const line = (items, off) => items.filter(item => item.w !== 'rocketbrain.databaseTreeSeveral').map(item => item === '-' ? '|' : (off.has(item.t) ? '~' : '') + item.t + (item.s ? '>' : '') + (item.k ? ` [${item.k}]` : '')).join('; ');
const offIn = text => new Set([...text.matchAll(/(?:^|; )~([^;[>]+?)(?= \[|>|;|$)/gu)].map(found => found[1]));

test('the menus of Database Explorer have the recorded rows in the recorded order', () => {
  for (const [place, lists] of Object.entries(recorded)) {
    const menu = menus.get(place);
    assert(menu, place);
    for (const [title, text] of Object.entries(lists)) {
      const items = title ? menu.items.find(item => item.t === title)?.s : menu.items, off = offIn(text);
      assert(items, `${place} › ${title}`);
      assert.equal(line(items, off), text, `${place} › ${title}`);
      for (const item of items) if (off.has(item.t)) assert(!item.c && !item.s?.length || item.t === 'Introspection Level', `${place} › ${title} › ${item.t} is off in the original`);
    }
  }
});

test('each menu stands at its own rows of the tree', () => {
  const places = [...menus.keys()];
  const pattern = menu => new RegExp(/viewItem =~ \/(.+)\/$/u.exec(menu.scope)[1], 'u');
  for (const [family, name] of [['mysql', 'mysql'], ['sqlite', 'sqlite'], ['sqlite', 'jdbc']]) for (const place of places.filter(item => item.startsWith(family + '.')).map(item => item.split('.')[1])) {
    for (const more of ['', '.other', '.fixed']) {
      const value = `rocketbrain.tree.${name}.${place}${more}`;
      assert.deepEqual(places.filter(item => pattern(menus.get(item)).test(value)), [`${family}.${place}`], value);
    }
  }
});

test('Show Diagram is on for the schemas, tables and views of every engine', () => {
  for (const place of ['mysql.schema', 'mysql.table', 'mysql.view', 'sqlite.schema', 'sqlite.table', 'sqlite.view']) {
    const rows = menus.get(place).items.find(item => item.t === 'Diagrams').s;
    assert.deepEqual(rows.map(row => row.c), ['rocketbrain.db.tree.diagram', 'rocketbrain.db.tree.diagramPopup'], place);
  }
  for (const place of ['sqlite.column', 'sqlite.tables']) assert.deepEqual(menus.get(place).items.find(item => item.t === 'Diagrams').s.map(row => row.c), [undefined, undefined], place);
});

test('SQL Generator is on where DataGrip had it on, for the rows of every engine', () => {
  const generator = place => menus.get(place).items.find(item => item.t === 'SQL Scripts')?.s?.find(item => item.t === 'SQL Generator…');
  for (const place of ['sqlite.schema', 'sqlite.tables', 'sqlite.views', 'sqlite.table', 'sqlite.view', 'mysql.schema', 'mysql.tables', 'mysql.views', 'mysql.table', 'mysql.view']) assert.equal(generator(place).c, 'rocketbrain.db.tree.sqlGenerator', place);
  for (const place of ['sqlite.column', 'sqlite.index', 'sqlite.trigger', 'mysql.column', 'mysql.routine']) assert.equal(generator(place)?.c, undefined, place);
  // The SQLite menus also serve the rows of JDBC drivers, and a schema other than the one connected keeps it off.
  assert.doesNotMatch(generator('sqlite.table').e ?? '', /tree\\\.jdbc/u);
  assert.match(generator('mysql.schema').e, /\\\.other/u);
});
