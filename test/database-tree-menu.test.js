'use strict';

const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { buildSync } = require('esbuild');
const recorded = require('./fixtures/database-tree-menus.json');
const { ROW_COMMANDS } = require('../src/db/live-row');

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
// Of the first rows of Introspection Level the one shows that a schema under Auto select has.
const levelKey = 'rocketbrain.introspectionLevel', isShown = (item, level = '0.0.0') => !item.w?.startsWith(levelKey) || new RegExp(/ =~ \/(.+)\/$/u.exec(item.w)[1], 'u').test(level);
// The sources of the recorded menus had no file of external objects (docs/desktop-05920-virtual-objects.md).
const ofFile = 'viewItem =~ /\\.external/';
const line = (items, off) => items.filter(item => item.w !== 'rocketbrain.databaseTreeSeveral' && item.w !== ofFile && isShown(item)).map(item => item === '-' ? '|' : (off.has(item.t) ? '~' : '') + item.t + (item.s ? '>' : '') + (item.k ? ` [${item.k}]` : '')).join('; ');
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

test('Introspection Level is changed at a schema and only shown below it', () => {
  const at = (place, level) => menus.get(place).items.find(item => item.t === 'Introspection Level').s.filter(item => item !== '-' && isShown(item, level)), marks = (place, level) => at(place, level).map(item => item.t + (new RegExp(/ =~ \/(.+)\/$/u.exec(item.on)[1], 'u').test(level) ? ' ✓' : ''));
  assert.deepEqual(marks('mysql.schema', '0.0.3'), ['Default (Auto select) ✓', 'Level 1: Names only', 'Level 2: Skip sources', 'Level 3: Everything']);
  assert.deepEqual(marks('mysql.schema', '2.1.2'), ['Default (Level 1: Names only)', 'Level 1: Names only', 'Level 2: Skip sources ✓', 'Level 3: Everything']);
  assert.deepEqual(marks('mysql.table', '0.3.0'), ['Default (Level 3: Everything) ✓', 'Level 1: Names only', 'Level 2: Skip sources', 'Level 3: Everything']);
  assert.deepEqual(at('mysql.schema', '0.0.3').map(item => [item.c, item.a]), [0, 1, 2, 3].map(level => ['rocketbrain.connections.introspectionLevel', level]));
  for (const place of ['mysql.table', 'server.user']) assert.ok(at(place, '0.0.0').length === 4 && at(place, '0.0.0').every(item => !item.c), place);
  for (const [place, menu] of menus) if (!/^(?:mysql|server)\./u.test(place)) assert.ok(!menu.items.some(item => item.t === 'Introspection Level' && item.s?.some(row => row.c)), place);
});

test('Edit External Objects File is there only for a source that has such a file, and its rows keep their own menu', () => {
  const pattern = text => new RegExp(/ =~ \/(.+)\/$/u.exec(text)[1], 'u'), stands = value => [...menus].filter(([, { scope }]) => { const [, one, exact] = /viewItem (?:=~ \/(.+)\/|== (\S+))$/u.exec(scope); return one ? new RegExp(one, 'u').test(value) : value === exact; }).map(([place]) => place);
  for (const place of ['mysql.schema', 'mysql.table', 'sqlite.table', 'virtual.key', 'virtual.view']) {
    const menu = [...menus].find(([name]) => name === place || name === place.replace('.', '-'))?.[1]; assert(menu, place);
    const found = menu.items.find(item => item.t === 'Tools').s.filter(item => item.t === 'Edit External Objects File'); assert.deepEqual(found.map(({ c, w }) => [c, w]), [['rocketbrain.db.tree.externalFile', ofFile]], place);
  }
  assert.deepEqual(['rocketbrain.tree.mysql.table', 'rocketbrain.tree.mysql.table.external', 'rocketbrain.virtual.key.external'].map(value => pattern(ofFile).test(value)), [false, true, true]);
  for (const value of ['rocketbrain.tree.mysql.schema', 'rocketbrain.tree.mysql.table', 'rocketbrain.tree.mysql.column', 'rocketbrain.tree.mysql.view', 'rocketbrain.virtual.key', 'rocketbrain.virtual.keys.one']) { const own = stands(value); assert.equal(own.length, 1, value); assert.deepEqual(stands(`${value}.external`), own, value); }
});

test('each menu stands at its own rows of the tree', () => {
  const places = [...menus.keys()];
  const pattern = menu => { const [, one, exact] = /viewItem (?:=~ \/(.+)\/|== (\S+))$/u.exec(menu.scope); return new RegExp(one ?? `^${exact.replaceAll('.', '\\.')}$`, 'u'); };
  for (const [family, name] of [['mysql', 'mysql'], ['sqlite', 'sqlite'], ['sqlite', 'jdbc']]) for (const place of places.filter(item => item.startsWith(family + '.') && !item.startsWith('sqlite.name-')).map(item => item.split('.')[1])) {
    for (const more of ['', '.other', '.fixed', ...name === 'jdbc' ? ['.importData', '.fixed.importData'] : []]) {
      const value = `rocketbrain.tree.${name}.${place}${more}`;
      assert.deepEqual(places.filter(item => pattern(menus.get(item)).test(value)), [`${family}.${place}`], value);
    }
  }
  // What a driver only names has the rows of SQLite too where the menus of its engine were not recorded.
  for (const place of places.filter(item => item.startsWith('sqlite.name-')).map(item => item.slice(12))) for (const more of ['', '.function', '.one', '.noRename', '.fixed']) for (const [engine, own] of [['hsqldb', `sqlite.name-${place}`], ['duckdb', `sqlite.name-${place}`], ['postgresql', `postgresql.${place}`]])
    assert.deepEqual(places.filter(item => pattern(menus.get(item)).test(`rocketbrain.names.${place}.${engine}${more}`)), [own], `${place}.${engine}${more}`);
});

test('the rows of Server Objects have menus of their own, with what DataGrip had off left off', () => {
  const placeOf = value => [...menus].filter(([, menu]) => { const one = /viewItem =~ \/(.+)\/$/u.exec(menu.scope)?.[1]; return one && new RegExp(one, 'u').test(value); }).map(([place]) => place);
  for (const place of ['objects', 'collations', 'collation', 'users', 'user']) for (const more of ['', '.fixed']) assert.deepEqual(placeOf(`rocketbrain.server.${place}${more}`), [`server.${place}`]);
  const titles = place => menus.get(`server.${place}`).items.filter(item => item !== '-').map(item => item.t), of = (place, ...way) => way.reduce((items, title) => { const found = items.find(item => item.t === title); return found.s ?? found; }, menus.get(`server.${place}`).items);
  const tail = ['Refresh', 'Rename…'], end = ['Introspection Level', 'SQL Scripts'], last = ['Tools', 'Import/Export', 'Diagrams', 'Diagnostics', 'Drop…'];
  assert.deepEqual(titles('user'), ['New', 'Modify User…', 'Copy/Paste', ...tail, 'Set Color', 'Quick Documentation', 'Compare Schema Structure With…', 'Navigation', 'Find Usages', ...end, 'Object Actions', ...last]);
  assert.deepEqual(titles('collation'), ['New', 'Copy/Paste', ...tail, 'Set Color', 'Quick Documentation', 'Compare Schema Structure With…', 'Navigation', 'Find Usages', ...end, ...last]);
  assert.deepEqual(titles('users'), ['New', 'Modify User…', 'Copy/Paste', ...tail, 'Open the List', 'Quick Documentation', 'Compare Schema Structure', ...end, 'Object Actions', ...last]);
  assert.deepEqual(titles('objects'), titles('collations')); assert.ok(!titles('objects').includes('Object Actions'));
  assert.equal(of('user', 'Navigation', 'Go to DDL').c, 'rocketbrain.db.server.goToDdl'); assert.equal(of('collation', 'Navigation', 'Go to DDL').c, undefined);
  assert.equal(of('user', 'SQL Scripts', 'Generate DDL to Clipboard').c, 'rocketbrain.db.server.copyDdl'); assert.equal(of('collation', 'SQL Scripts', 'Generate DDL to Clipboard').c, undefined); assert.equal(of('users', 'SQL Scripts', 'Run SQL Script…').c, 'rocketbrain.db.server.runScript');
  for (const place of ['objects', 'collations', 'collation', 'users', 'user']) { for (const title of ['Rename…', 'Drop…']) assert.equal(of(place, title).c, undefined); assert.match(of(place, 'New', 'Schema').e, /fixed/u); }
});

test('the rows of a DDL data source have the actions that need no connection, at rows no other menu stands at', () => {
  const own = place => menus.get(place).items.flatMap(function rows(item) { return item === '-' ? [] : item.s ? item.s.flatMap(rows) : item.c?.startsWith('rocketbrain.db.') ? [[item.t, item.k, item.c]] : []; });
  assert.deepEqual(own('ddl.source'), [['Properties', 'Ctrl+Alt+Shift+S', 'rocketbrain.db.ddl.properties'], ['Duplicate', 'Ctrl+D', 'rocketbrain.db.ddl.duplicate'], ['Refresh', 'Ctrl+F5', 'rocketbrain.db.explorer.refresh'], ['Remove Data Source…', 'Delete', 'rocketbrain.db.ddl.remove']]);
  for (const place of ['table', 'view', 'routine', 'name', 'column']) assert.deepEqual(own(`ddl.${place}`), [['Refresh', 'Ctrl+F5', 'rocketbrain.db.explorer.refresh'], ['Go to DDL', 'Ctrl+B', 'rocketbrain.db.ddl.open'], ...place === 'column' ? [] : [['Generate DDL to Clipboard', 'Ctrl+Alt+Shift+G', 'rocketbrain.db.ddl.copyDdl']]]);
  // The order DataGrip 2026.3 had.
  const titles = place => menus.get(`ddl.${place}`).items.map(item => item === '-' ? '|' : item.t).join('; '), rest = 'Copy/Paste; Refresh; |; Rename…; Set Color; |; Quick Documentation; Compare Schema Structure With…; Navigation; Find Usages; |; SQL Scripts; Tools; Diagrams; |; Diagnostics; |; Drop…';
  assert.equal(titles('source'), 'Properties; |; New; Copy/Paste; Refresh; Deactivate; |; Rename…; Move; Set Color; |; Quick Documentation; Compare Schema Structure; Navigation; |; SQL Scripts; Tools; Diagrams; DDL Mapping; |; Diagnostics; |; Remove Data Source…');
  for (const [place, name] of [['table', 'Table'], ['view', 'View'], ['column', 'Column']]) assert.equal(titles(place), `New; Modify ${name}…; ${rest}`); assert.equal(titles('routine'), `New; ${rest}`);
  assert.ok(menus.get('ddl.source').scope.endsWith('viewItem == rocketbrain.ddlSource'));
  for (const [value, place] of [['rocketbrain.ddlObject.table', 'table'], ['rocketbrain.ddlObject.view', 'view'], ['rocketbrain.ddlObject.routine', 'routine'], ['rocketbrain.ddlObject.name', 'name'], ['rocketbrain.ddlColumn', 'column']])
    assert.deepEqual([...menus].filter(([, menu]) => { const one = /viewItem =~ \/(.+)\/$/u.exec(menu.scope)?.[1]; return one && new RegExp(one, 'u').test(value); }).map(([found]) => found), [`ddl.${place}`], value);
});

test('Show Diagram is on for the schemas, tables and views of every engine', () => {
  for (const place of ['mysql.schema', 'mysql.table', 'mysql.view', 'sqlite.schema', 'sqlite.table', 'sqlite.view']) {
    const rows = menus.get(place).items.find(item => item.t === 'Diagrams').s;
    assert.deepEqual(rows.map(row => row.c), ['rocketbrain.db.tree.diagram', 'rocketbrain.db.tree.diagramPopup'], place);
  }
  for (const place of ['sqlite.column', 'sqlite.tables']) assert.deepEqual(menus.get(place).items.find(item => item.t === 'Diagrams').s.map(row => row.c), [undefined, undefined], place);
  const kept = menus.get('jdbcOutline');
  assert.match(kept.scope, /viewItem == rocketbrain\.jdbcOutline$/u);
  assert.deepEqual(kept.items.map(item => item.t), ['Quick Documentation', 'Tools', 'Diagrams']);
  assert.equal(kept.items[0].c, 'rocketbrain.desktop.sourceDocumentation');
  assert.deepEqual(kept.items[1].s, [{ t: 'Full-Text Search…', k: 'Ctrl+Alt+Shift+F', c: 'rocketbrain.db.searchRows' }]);
  assert.deepEqual(kept.items[2].s.map(item => item.c), ['rocketbrain.db.explorer.diagram', 'rocketbrain.db.explorer.diagramPopup']);
});

test('SQL Generator is on where DataGrip had it on, for the rows of every engine', () => {
  const generator = place => menus.get(place).items.find(item => item.t === 'SQL Scripts')?.s?.find(item => item.t === 'SQL Generator…');
  for (const place of ['sqlite.schema', 'sqlite.tables', 'sqlite.views', 'sqlite.table', 'sqlite.view', 'mysql.schema', 'mysql.tables', 'mysql.views', 'mysql.table', 'mysql.view']) assert.equal(generator(place).c, 'rocketbrain.db.tree.sqlGenerator', place);
  for (const place of ['sqlite.column', 'sqlite.index', 'sqlite.trigger', 'mysql.column', 'mysql.routine']) assert.equal(generator(place)?.c, undefined, place);
  // The SQLite menus also serve the rows of JDBC drivers. A schema other than the one connected has it too, as its text is asked by source and schema.
  for (const place of ['sqlite.table', 'mysql.schema', 'mysql.table']) assert.equal(generator(place).e, undefined, place);
});

/** A row of the menu of a place, by its titles. */
const rowOf = (place, ...titles) => { let items = menus.get(place).items, found; for (const title of titles) { found = items.find(item => item.t === title); items = found?.s ?? []; } return found; };
test('Find Usages is on for schemas, objects, columns, foreign keys, indexes and triggers', () => {
  for (const family of ['mysql', 'sqlite']) {
    for (const place of ['schema', 'table', 'view', ...family === 'mysql' ? ['routine'] : [], 'column', 'foreignKey', 'index', 'trigger']) assert.equal(rowOf(`${family}.${place}`, 'Find Usages').c, 'rocketbrain.db.tree.findUsages', place);
    // What the original finds for these two was not seen.
    for (const place of ['key', 'check']) assert.equal(rowOf(`${family}.${place}`, 'Find Usages').c, undefined, place);
  }
});

test('Import into a JDBC schema or table requires a writable row with import support', () => {
  for (const place of ['sqlite.table', 'sqlite.schema', 'sqlite.tables']) {
    const row = rowOf(place, 'Import/Export', 'Import Data from File(s)…');
    assert.equal(row.c, 'rocketbrain.db.tree.importFiles');
    assert.equal(row.e, '!(viewItem =~ /\\.fixed/) && (!(viewItem =~ /\\.tree\\.jdbc/) || viewItem =~ /\\.importData/)');
  }
  assert.equal(rowOf('sqlite.view', 'Import/Export', 'Import Data from File(s)…'), undefined);
});
test('JDBC view DDL actions use the capability of the schema; original text and editing remain separate', () => {
  const gate = '!(viewItem =~ /\\.noViewDdl/)';
  assert.equal(rowOf('sqlite.view', 'Navigation', 'Go to DDL').e, gate);
  for (const place of ['sqlite.view', 'sqlite.views']) {
    for (const target of ['Generate DDL to Clipboard', 'Generate DDL to Query Console']) assert.equal(rowOf(place, 'SQL Scripts', target).e, gate);
    assert.equal(rowOf(place, 'SQL Scripts', 'Request and Copy Original DDL').e, '!(viewItem =~ /\\.tree\\.jdbc/)');
  }
});
test('Add Bookmark of a menu is the F11 of its row, and a folder has none', () => {
  const places = [...menus.keys()].filter(place => /^(?:mysql|sqlite)\.(?!name-)/u.test(place)), folders = places.filter(place => /s$/u.test(place));
  assert.ok(folders.length > 10);
  for (const place of places) assert.deepEqual([rowOf(place, 'Tools', 'Add Bookmark')].map(item => item && [item.k, item.c, item.e]), [folders.includes(place) ? undefined : ['F11', 'rocketbrain.db.tree.key.bookmark', undefined]], place);
});

test('Quick Documentation of a menu is on where Ctrl+Q shows something, and what F4 does on a folder is left off', () => {
  const at = Object.fromEntries([...menus.keys()].filter(place => /^(?:mysql|sqlite)\./u.test(place)).map(place => [place, rowOf(place, 'Quick Documentation')]).filter(([, item]) => item.c).map(([place, item]) => [place, [item.c, item.e]]));
  // The SQLite menus also serve the rows of JDBC drivers.
  const popup = 'rocketbrain.desktop.sourceDocumentation', places = ['schema', 'table', 'view', 'column', 'key', 'foreignKey', 'index', 'check', 'trigger'];
  assert.deepEqual(at, Object.fromEntries([...places, 'routine'].map(place => `mysql.${place}`).concat([...places, ...['routine', 'sequence', 'type', 'synonym', 'constant', 'package', 'rule'].map(place => `name-${place}`)].map(place => `sqlite.${place}`))
    .map(place => [place, [popup, place.startsWith('mysql.') ? undefined : '!(viewItem =~ /\\.noDocumentation/)']])));
  assert.deepEqual(menus.get('jdbcDocumentation').items, [{ t: 'Quick Documentation', k: 'Ctrl+Q', c: popup }]);
  for (const place of ['mysql.tables', 'sqlite.columns']) assert.equal(rowOf(place, 'Open the List').c, undefined, place);
});

test('what still works in the default schema of the connection only is off on the rows of another one, and the rest goes by its row', () => {
  const flat = items => items.flatMap(item => item === '-' ? [] : item.s ? flat(item.s) : [item]);
  const lines = [...menus].filter(([place]) => place.startsWith('mysql.')).flatMap(([, menu]) => flat(menu.items)).filter(item => ROW_COMMANDS[item.c]), bound = new Set();
  // db/live-row.js refuses such a row for an action that hands on the bare name of a table.
  for (const { t, c, e = '' } of lines) { assert.equal(/\\\.other/u.test(e), ROW_COMMANDS[c].startsWith('front'), `${t}: ${c} is ${ROW_COMMANDS[c]}`); if (/\\\.other/u.test(e)) bound.add(c.replace('rocketbrain.', '')); }
  assert.deepEqual([...bound].sort(), ['db.tree.diagnosticFiles', 'db.tree.generatePojos', 'db.tree.runRoutine', 'schema.compareOriginProfile']);
  for (const place of ['mysql.table', 'mysql.view', 'sqlite.schema']) assert.equal(rowOf(place, 'Compare Schema Structure With…').c, undefined, place);
});
