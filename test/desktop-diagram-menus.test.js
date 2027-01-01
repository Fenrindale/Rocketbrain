'use strict';

// The context menus of a diagram, and drawing and removing a virtual foreign key in it (src/db/schema-erd-menu.js, schema-erd-view.js, schema-erd-vscode.js;
// docs/desktop-05920-virtual-objects.md). RECORDED holds the rows DataGrip 2026.3 had on 2027-01-01: ~ for one that was off, > for one with rows below it.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { buildDiagram, defaultLayout, nodeSize, edgeRoute, card } = require('../src/db/schema-erd');
const { diagramHtml } = require('../src/db/schema-erd-view');
const { diagramMenu, offered } = require('../src/db/schema-erd-menu');
const { registerSchemaDiagrams } = require('../src/db/schema-erd-vscode');
const { createExplorerRows } = require('../src/db/explorer-rows');
const { createVirtualObjects } = require('../src/db/virtual-objects-vscode');
const { parseExternal, contentsOf } = require('../src/db/virtual-objects');
const { browserRuntime } = require('./helpers/browser-runtime');
const { rowWindow, wholeTable } = require('./helpers/row-window');

const LAYOUTS = {
  'Layout': 'Orthogonal>; Tree>; Radial>; Nets>; ~Diagram Specific', 'Layout > Orthogonal': 'Compact; Hierarchic Groups; Hierarchic; Orthogonal Groups; Series Parallel; Channel',
  'Layout > Tree': '~Compact; ~Balloons; Edge Bundled Balloons; ~Family; ~Generic; ~Wide', 'Layout > Radial': 'Circular; Edge Bundled Circular; Radial; Edge Bundled Radial; Single Cycle', 'Layout > Nets': 'Organic; Edge Bundled Organic; Random',
  'Orientation': '↑ Bottom to Top; ↓ Top to Bottom; → Left to Right; ← Right to Left', 'Appearance': 'Show Grid; Show Edge Labels; Show Bridges; Merge Edges>; Edge Shape>', 'Appearance > Merge Edges': 'By Sources; By Targets',
  'Appearance > Edge Shape': 'Arc; Bezier; Quad Curve; Spline; Straight Polyline; Smoothed Polyline', 'Behaviour': 'Snap to Grid; Fit Content After Layout; Show Structure View for Selected Node',
  'Export Diagram': 'Open in Web Editor>; Copy to Clipboard>; Export to File>; Export to Image…; Print…', 'Export Diagram > Open in Web Editor': 'yEd Live; JGraph diagrams.net; Graphviz Online; Graphviz Online with Positions; Mermaid Live; PlantUML Web Server',
  'Export Diagram > Copy to Clipboard': 'as Mermaid; as PlantUML; as Graphviz DOT; as Graphviz DOT with Positions', 'Export Diagram > Export to File': 'YEd .graphml; JGraph .drawio; Graphviz .dot; Graphviz .dot with Positions; Mermaid .md; PlantUML; IDEA .uml',
  'Content': 'New>; Show Categories>', 'Content > Show Categories': 'Key columns; Columns; Virtual foreign keys; Comments'
};
const TAIL = 'Analyze Graph>; Refactor>; |; Layout>; Orientation>; Apply Current Layout [Shift+F5]; Auto Route Edges [F5]; |; Appearance>; |; Behaviour>; |; Copy Diagram to Clipboard; Copy Selection to Clipboard; Export Diagram>';
const ANYWHERE = { ...LAYOUTS, 'Content > New': 'Table; Materialized View; View; |; Virtual View; ~Note; ~Note with element docs', 'Refactor': '~Rename… [Shift+F6]; Modify Schema… [Ctrl+F6]; |; ~Copy… [F5]',
  'Analyze Graph': 'Show Graph Characteristics…; ~Focus On Selected Nodes; ~Focus On Node Neighborhood…; ~Focus On Paths Between Two Nodes…; Focus On Cycles…; Measure Centrality…; Automatic Clustering…' };
const RECORDED = {
  canvas: { '': `Content>; |; ${TAIL}`, ...ANYWHERE }, line: { '': `Content>; |; Delete [Delete]; |; ${TAIL}`, ...ANYWHERE },
  table: { ...LAYOUTS, '': `Selected Element Actions>; Content>; |; Delete [Delete]; |; ${TAIL}`,
    'Selected Element Actions': 'Copy [Ctrl+C]; Copy Reference [Ctrl+Alt+Shift+C]; |; Find Usages [Alt+F7]; Show>; Go To>; |; Modify Table… [Ctrl+F6]', 'Selected Element Actions > Show': 'Quick Definition [Ctrl+Shift+I]; Quick Type Definition; Quick Documentation [Ctrl+Q]',
    'Selected Element Actions > Go To': 'Data [F4]; Go to DDL [Ctrl+B]; Database Explorer [Alt+Shift+B]', 'Content > New': 'Column; Unique Key; Foreign Key; Index; Check; |; Note; Note with element docs',
    'Analyze Graph': 'Show Graph Characteristics…; Focus On Selected Nodes; Focus On Node Neighborhood…; ~Focus On Paths Between Two Nodes…; Focus On Cycles…; Measure Centrality…; Automatic Clustering…',
    'Refactor': 'Rename… [Shift+F6]; Modify Table… [Ctrl+F6]; |; ~Introduce Variable… [Ctrl+Alt+V]; |; ~Inline… [Ctrl+Alt+N]; |; Move… [F6]; ~Copy… [F5]; ~Safe Delete… [Alt+Delete]' }
};
const line = rows => rows.map(row => row === '-' ? '|' : row.t + (row.s ? '>' : '') + (row.k ? ` [${row.k}]` : '')).join('; ');
const below = (rows, way) => way === '' ? rows : way.split(' > ').reduce((found, title) => found.find(row => row.t === title)?.s, rows);
const all = (rows, way = '') => [[way, rows], ...rows.flatMap(row => row.s ? all(row.s, way ? `${way} > ${row.t}` : row.t) : [])];

test('the menus of a diagram have the rows of the original, in its order, with its names and keys', () => {
  for (const [at, lists] of Object.entries(RECORDED)) {
    const rows = diagramMenu(at);
    for (const [way, text] of Object.entries(lists)) {
      const own = below(rows, way); assert.ok(own, `${at} › ${way}`); assert.equal(line(own), text.replaceAll('~', ''), `${at} › ${way}`);
      // What was off there does nothing here either.
      for (const [index, item] of text.split('; ').entries()) if (item.startsWith('~')) assert.ok(!own[index].c, `${at} › ${way} › ${item}`);
    }
    assert.deepEqual(all(rows).map(([way]) => way).sort(), Object.keys(lists).sort(), at);
    // A row with rows below it has no command of its own, and each command is one the page or the host knows.
    for (const [way, list] of all(rows)) for (const row of list) if (row !== '-' && row.c) assert.match(row.c, /^(?:page\.(?:grid|labels|fitAfter|keys|columns|virtual|layout|image|hide)|edge\.remove|row\.\w+)$/u, `${way} › ${row.t}`);
  }
  assert.equal(line(diagramMenu('view')), line(diagramMenu('table'))); assert.equal(line(below(diagramMenu('view'), 'Refactor')), RECORDED.table.Refactor.replaceAll('~', '').replace('Table', 'View'));
  assert.deepEqual(all(diagramMenu('canvas')).flatMap(([, rows]) => rows).filter(row => row.c === 'page.hide' || row.c === 'edge.remove'), []);
});

test('a row of these menus is on where the menu of the same row in Database Explorer has it on', () => {
  const file = path.join(__dirname, '../desktop/workbench/rocketbrainDatabaseTreeMenu.ts'), module = { exports: {} };
  new Function('module', 'exports', 'require', buildSync({ entryPoints: [file], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vs/*'] }).outputFiles[0].text)(module, module.exports, require);
  const menus = new Map(module.exports.databaseTreeMenus([]).map(menu => [menu.place, menu.items])), flat = rows => rows.flatMap(row => row === '-' ? [] : row.s ? flat(row.s) : [row]);
  const holds = (condition, value) => !condition || condition.split(' && ').every(one => one.startsWith('!') !== new RegExp(/\/(.+)\//u.exec(one)[1], 'u').test(value)); let count = 0;
  const acts = { canvas: ['newTable', 'newView', 'newMaterializedView', 'newVirtualView'], box: ['copyReference', 'findUsages', 'editData', 'goToDdl', 'modify', 'rename', 'newColumn', 'newKey', 'newForeignKey', 'newIndex', 'newCheck'] };
  for (const [family, engine] of [['mysql'], ['sqlite'], ['jdbc'], ['jdbc', 'postgresql'], ['jdbc', 'oracle'], ['jdbc', 'sqlserver'], ['jdbc', 'h2']]) for (const place of ['schema', 'table', 'view']) for (const marks of ['', '.fixed', '.guarded', ...family === 'mysql' ? [] : ['.noViewDdl', '.noDocumentation']]) {
    const value = `rocketbrain.tree.${family}.${place}${engine ? `.${engine}` : ''}${marks}`, rows = flat(menus.get(`database-${engine ?? (family === 'mysql' ? 'mysql' : 'sqlite')}-${place}`) ?? []); assert.ok(rows.length, value);
    const isOn = act => rows.some(row => row.c === `rocketbrain.db.tree.${act}` && holds(row.e, value)), found = offered(value);
    assert.deepEqual(acts[place === 'schema' ? 'canvas' : 'box'].filter(act => found.includes(act)), acts[place === 'schema' ? 'canvas' : 'box'].filter(isOn), value);
    if (place !== 'schema') assert.deepEqual([found.includes('documentation'), found.includes('reveal')], [rows.some(row => row.c === 'rocketbrain.desktop.sourceDocumentation' && holds(row.e, value)), true], value); count++;
  }
  assert.equal(count, 99); assert.deepEqual([offered(undefined), offered('rocketbrain.tree.mysql.column'), offered('undefined.guarded')], [[], [], []]);
});

// ----- The page
const runtime = browserRuntime(), options = { skip: runtime.skip, timeout: 60000 };
let shared; const browser = () => shared ??= runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); test.after(async () => { await (await shared)?.close(); });
const column = (name, primaryKey = false) => ({ name, type: 'int', primaryKey });
const table = (name, ...columns) => ({ name, kind: 'table', columns });
const edge = (kind, child, from, parent, to) => ({ kind, id: `${kind}:${child}.${from}`, name: `${child}_${parent}`, child, parent, parentSchema: 'shop', parentVisible: true, pairs: [{ child: from, parent: to }] });
const catalog = { database: 'shop', coverage: { foreignKeys: 'loaded' }, views: [{ ...table('open_loans', column('nr')), kind: 'view' }],
  tables: [table('book', column('id', true), column('title')), table('loan', column('nr', true), column('book_id'), column('shelf_id')), table('shelf', column('id', true), column('label'))] };
const ALL = { canvas: ['newTable', 'newView', 'newVirtualView'], table: ['copyReference', 'findUsages', 'documentation', 'editData', 'goToDdl', 'reveal', 'modify', 'newColumn', 'newKey', 'newForeignKey', 'newIndex', 'newCheck', 'rename'], view: ['copyReference', 'findUsages', 'editData', 'reveal'], draw: true };

async function open(t, { edges = [edge('virtual', 'loan', 'book_id', 'book', 'id'), edge('rule', 'loan', 'shelf_id', 'shelf', 'id')], can = ALL, popup } = {}) {
  const page = await (await browser()).newPage({ viewport: { width: 1100, height: 760 } }), errors = [], sent = [], diagram = buildDiagram(catalog, { logical: edges }), layout = defaultLayout(diagram);
  page.setDefaultTimeout(5000); page.on('pageerror', error => errors.push(error.message)); t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.exposeFunction('hostMessage', value => { if (value.type !== 'ready') sent.push(value); });
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: value => window.hostMessage(value) }); }); await page.setContent(diagramHtml('testdiagram'));
  const tell = message => page.evaluate(data => window.dispatchEvent(new MessageEvent('message', { data })), message), message = { type: 'diagram', token: 'one', diagram, layout, defaultLayout: layout, ...(popup && { popup }) };
  await tell(message); await page.waitForFunction(() => document.getElementById('diagram').dataset.zoom !== undefined); await tell({ type: 'menu', token: 'one', can }); await page.getByRole('button', { name: 'Actual Size' }).click();
  const canvas = await page.locator('#diagram').boundingBox(), at = name => layout.positions.find(item => item.name === name), node = name => diagram.nodes.find(item => item.name === name);
  /** The middle of the row of a column, or a point at one of its ends. */
  const place = (name, own, end) => {
    const { columns } = node(name), plain = columns.filter(item => !item.primaryKey), order = [...plain, ...columns.filter(item => item.primaryKey)], index = order.findIndex(item => item.name === own), { width } = nodeSize(node(name)), split = index >= plain.length && plain.length ? card.split : 0;
    return [canvas.x + at(name).x + (end === 'right' ? width : end === 'left' ? 0 : width / 2), canvas.y + at(name).y + card.header + 3 + index * card.row + split + card.row / 2];
  };
  const head = name => [canvas.x + at(name).x + 24, canvas.y + at(name).y + 12], chosen = () => page.locator('#diagram').evaluate(({ dataset }) => [dataset.selected, dataset.line]);
  const menu = (depth = 0) => page.locator('.rows').nth(depth).evaluate(box => [...box.children].map(item => item.className === 'line' ? '|' : `${item.getAttribute('aria-disabled') ? '~' : ''}${item.getAttribute('aria-checked') === 'true' ? '✓' : ''}${item.querySelector('.label').textContent}`).join('; '));
  const choose = async (...titles) => { for (const [depth, title] of titles.entries()) { const item = page.locator('.rows').nth(depth).locator('button', { has: page.locator('.label', { hasText: new RegExp(`^${title}$`, 'u') }) }); if (depth < titles.length - 1) await item.hover(); else await item.click(); } };
  const told = async count => { for (const end = Date.now() + 3000; sent.length < count && Date.now() < end;) await new Promise(resolve => setTimeout(resolve, 15)); return sent.splice(0).map(({ token, ...rest }) => rest); };
  return { page, tell, message, layout, diagram, canvas, place, head, chosen, menu, choose, told, empty: [canvas.x + 6, canvas.y + 6], count: () => page.locator('.rows').count() };
}

test('a right click opens the menu of the canvas, a box or a line, and its rows do what they say', options, async t => {
  const { page, chosen, menu, choose, told, head, place, empty, count } = await open(t), right = { button: 'right' };
  await page.mouse.click(...empty, right);
  assert.equal(await menu(), 'Content; |; Analyze Graph; Refactor; |; Layout; Orientation; Apply Current Layout; ~Auto Route Edges; |; Appearance; |; Behaviour; |; ~Copy Diagram to Clipboard; ~Copy Selection to Clipboard; Export Diagram');
  await choose('Content', 'New', 'Table'); assert.deepEqual([await told(1), await count()], [[{ type: 'row', act: 'newTable' }], 0]);
  await page.mouse.click(...empty, right); await page.locator('.rows button', { hasText: 'Content' }).hover(); await page.locator('.rows').nth(1).locator('button', { hasText: 'New' }).hover();
  assert.equal(await menu(2), 'Table; ~Materialized View; View; |; Virtual View; ~Note; ~Note with element docs');
  // A row that is off does nothing and leaves the menu open.
  await page.locator('.rows').nth(2).locator('button', { hasText: 'Materialized View' }).click({ force: true }); assert.equal(await count(), 3);
  await page.mouse.click(700, 740); assert.equal(await count(), 0);
  await page.mouse.click(...head('loan'), right); assert.deepEqual(await chosen(), ['loan', '']); assert.match(await menu(), /^Selected Element Actions; Content; \|; Delete; \|; /u);
  await choose('Selected Element Actions', 'Go To', 'Data'); assert.deepEqual(await told(1), [{ type: 'row', act: 'editData', name: 'loan' }]);
  // On a column it is the menu of the box. A view can do less.
  await page.mouse.click(...place('book', 'title'), right); assert.deepEqual(await chosen(), ['book', '']); await choose('Content', 'New', 'Foreign Key'); assert.deepEqual(await told(1), [{ type: 'row', act: 'newForeignKey', name: 'book' }]);
  await page.mouse.click(...head('open_loans'), right); await page.locator('.rows button', { hasText: 'Selected Element Actions' }).hover(); assert.equal(await menu(1), '~Copy; Copy Reference; |; Find Usages; Show; Go To; |; ~Modify View…');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); assert.deepEqual([await count(), await page.evaluate(() => document.activeElement.id)], [0, 'viewport']);
});

test('the marks of the menu and of the toolbar are the same, and Delete takes a box out of the picture until Refresh', options, async t => {
  const { page, chosen, menu, choose, told, head, empty, tell, message } = await open(t), right = { button: 'right' }, pressed = name => page.getByRole('button', { name, exact: true }).getAttribute('aria-pressed');
  const marks = async (...titles) => { await page.mouse.click(...empty, right); for (const [depth, title] of titles.entries()) await page.locator('.rows').nth(depth).locator('button', { hasText: title }).hover(); const text = await menu(titles.length); await page.mouse.click(700, 740); return text; };
  assert.equal(await marks('Content', 'Show Categories'), '✓Key columns; ✓Columns; ✓Virtual foreign keys; ~Comments');
  await page.mouse.click(...empty, right); await choose('Content', 'Show Categories', 'Virtual foreign keys'); assert.equal(await pressed('Virtual foreign keys'), 'false'); await page.getByRole('button', { name: 'Columns', exact: true }).click();
  assert.equal(await marks('Content', 'Show Categories'), '✓Key columns; Columns; Virtual foreign keys; ~Comments'); for (const name of ['Columns', 'Virtual foreign keys']) await page.getByRole('button', { name, exact: true }).click();
  assert.equal(await marks('Appearance'), '✓Show Grid; ✓Show Edge Labels; ~Show Bridges; Merge Edges; Edge Shape'); const before = await page.locator('#diagram').evaluate(canvas => canvas.toDataURL());
  await page.mouse.click(...empty, right); await choose('Appearance', 'Show Grid'); assert.equal(await marks('Appearance'), 'Show Grid; ✓Show Edge Labels; ~Show Bridges; Merge Edges; Edge Shape'); assert.notEqual(await page.locator('#diagram').evaluate(canvas => canvas.toDataURL()), before);
  await page.mouse.click(...empty, right); await choose('Behaviour', 'Fit Content After Layout'); await page.keyboard.press('Shift+F5'); assert.notEqual(await page.locator('#diagram').getAttribute('data-zoom'), '1'); await page.getByRole('button', { name: 'Actual Size' }).click();
  await page.mouse.click(...head('book'), right); await choose('Delete'); assert.deepEqual(await chosen(), ['', '']); await page.mouse.click(...head('book')); assert.deepEqual(await chosen(), ['', '']);
  await tell({ ...message, token: 'two', keepPositions: true }); await page.mouse.click(...head('book')); assert.deepEqual(await chosen(), ['', ''], 'a change of the diagram leaves it out');
  await page.getByRole('button', { name: 'Refresh Data Model' }).click(); assert.deepEqual(await told(1), [{ type: 'refresh' }]); await tell({ ...message, token: 'three', keepPositions: true }); await page.mouse.click(...head('book')); assert.deepEqual(await chosen(), ['book', '']);
});

test('a line can be chosen, and Delete is on only for a virtual foreign key of the file', options, async t => {
  const { page, chosen, menu, told, canvas, diagram, layout } = await open(t, { edges: [edge('virtual', 'loan', 'book_id', 'book', 'id'), edge('rule', 'loan', 'shelf_id', 'shelf', 'id')] });
  // Both lines begin at loan. The page draws them where edgeRoute says; the first point of the way that belongs to one line alone chooses it.
  const box = name => ({ ...layout.positions.find(item => item.name === name), ...nodeSize(diagram.nodes.find(item => item.name === name)) });
  const find = async id => {
    const index = diagram.edges.findIndex(item => item.id === id), { child, parent } = diagram.edges[index], { points } = edgeRoute(box(child), box(parent), { count: 2, at: index, inCount: 1, inAt: 0 }, diagram.nodes.filter(({ name }) => name !== child && name !== parent).map(({ name }) => box(name)));
    for (let at = points.length - 1; at > 0; at--) for (const share of [0.5, 0.3, 0.7]) { const [x, y] = [0, 1].map(axis => points[at - 1][axis] + (points[at][axis] - points[at - 1][axis]) * share), place = [canvas.x + x, canvas.y + y]; await page.mouse.click(...place); const [name, own] = await chosen(); if (!name && own === id) return place; }
    throw Error(`no line ${id}`);
  };
  const file = await find('virtual:loan.book_id'); await page.keyboard.press('Delete'); assert.deepEqual(await told(1), [{ type: 'removeKey', id: 'virtual:loan.book_id' }]);
  await page.mouse.click(...file, { button: 'right' }); assert.match(await menu(), /^Content; \|; Delete; \|; Analyze Graph/u); await page.keyboard.press('Escape');
  const rule = await find('rule:loan.shelf_id'); await page.keyboard.press('Delete'); await page.mouse.click(...rule, { button: 'right' }); assert.match(await menu(), /^Content; \|; ~Delete; \|; Analyze Graph/u); await page.keyboard.press('Escape'); assert.deepEqual(await told(0), []);
  // Without the virtual keys the line is not there, and nothing of it stays chosen.
  await page.getByRole('button', { name: 'Virtual foreign keys' }).click(); assert.deepEqual(await chosen(), ['', '']); await page.mouse.click(...file); assert.deepEqual(await chosen(), ['', '']);
});

test('the keyboard opens the menu and goes through it, and the keys it shows work without it', options, async t => {
  const { page, told, head, menu, count, tell } = await open(t), now = () => page.evaluate(() => document.activeElement.querySelector?.('.label')?.textContent ?? document.activeElement.id);
  await page.mouse.click(...head('loan')); await page.keyboard.press('Shift+F10'); assert.equal(await count(), 1); await page.keyboard.press('ArrowDown'); assert.equal(await now(), 'Selected Element Actions');
  await page.keyboard.press('ArrowRight'); assert.equal(await now(), 'Copy Reference', 'the first row that is on'); await page.keyboard.press('ArrowUp'); assert.equal(await now(), 'Modify Table…'); await page.keyboard.press('ArrowLeft'); assert.deepEqual([await now(), await count()], ['Selected Element Actions', 1]);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); assert.equal(await now(), 'Delete'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  assert.deepEqual([await told(1), await count(), await now()], [[{ type: 'row', act: 'copyReference', name: 'loan' }], 0, 'viewport']);
  // A menu below whose rows are all off can still be left by the keyboard.
  await page.keyboard.press('Shift+F10'); for (let at = 0; at < 6; at++) await page.keyboard.press('ArrowDown'); assert.equal(await now(), 'Layout'); await page.keyboard.press('ArrowRight'); assert.equal(await now(), 'Orthogonal'); await page.keyboard.press('ArrowRight'); assert.equal(await count(), 3);
  await page.keyboard.press('ArrowLeft'); assert.equal(await now(), 'Orthogonal'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); assert.deepEqual([await count(), await now()], [0, 'viewport']);
  for (const [key, act] of [['F4', 'editData'], ['Control+b', 'goToDdl'], ['Control+F6', 'modify'], ['Shift+F6', 'rename'], ['Alt+F7', 'findUsages'], ['Control+q', 'documentation'], ['Alt+Shift+B', 'reveal'], ['Control+Alt+Shift+C', 'copyReference']]) { await page.keyboard.press(key); assert.deepEqual(await told(1), [{ type: 'row', act, name: 'loan' }], key); }
  // On a view of a source that cannot do it, and on nothing, the keys do nothing.
  await page.mouse.click(...head('open_loans')); for (const key of ['Control+F6', 'Shift+F6', 'Control+b']) await page.keyboard.press(key); await page.mouse.click(6, 700); await page.keyboard.press('F4'); await page.keyboard.press('Delete'); assert.deepEqual(await told(0), []);
  await page.keyboard.press('ContextMenu'); assert.match(await menu(), /^Content; /u); await tell({ type: 'stale', text: 'gone' }); assert.equal(await count(), 0); await page.keyboard.press('Shift+F10'); assert.equal(await count(), 0);
});

test('a key is drawn from the point of one column to another column, and Escape or letting go elsewhere stores nothing', options, async t => {
  const { page, told, place, head, tell, message, chosen } = await open(t, { edges: [] }), shown = id => page.locator(id).isVisible(), pull = async (from, ...to) => { await page.mouse.move(from[0] - 3, from[1]); await page.mouse.move(...from); await page.mouse.down(); for (const point of to) await page.mouse.move(...point, { steps: 4 }); };
  assert.equal(await shown('#end-right'), false); await page.mouse.move(...place('loan', 'book_id')); assert.deepEqual([await shown('#end-left'), await shown('#end-right')], [true, true]);
  await pull(place('loan', 'book_id', 'right'), place('book', 'id')); assert.deepEqual([await shown('#link'), await shown('#aim')], [true, true]); await page.mouse.up(); assert.deepEqual([await told(1), await shown('#link'), await shown('#aim')], [[{ type: 'drawKey', child: 'loan', column: 'book_id', parent: 'book', target: 'id' }], false, false]);
  await pull(place('loan', 'shelf_id', 'left'), place('shelf', 'id')); await page.keyboard.press('Escape'); assert.equal(await shown('#link'), false); await page.mouse.up();
  await pull(place('loan', 'shelf_id', 'left'), head('shelf')); assert.equal(await shown('#aim'), false, 'the name of a table is no column'); await page.mouse.up(); await pull(place('loan', 'shelf_id', 'left'), place('loan', 'shelf_id')); await page.mouse.up(); assert.deepEqual(await told(0), []);
  // A table can refer to itself.
  await pull(place('loan', 'book_id', 'left'), place('loan', 'nr')); await page.mouse.up(); assert.deepEqual(await told(1), [{ type: 'drawKey', child: 'loan', column: 'book_id', parent: 'loan', target: 'nr' }]);
  // From the middle of a row the box moves, as before.
  const [x, y] = head('loan'); await pull(place('loan', 'book_id'), [place('loan', 'book_id')[0] + 40, place('loan', 'book_id')[1] + 30]); await page.mouse.up(); await page.mouse.click(x + 40, y + 30); assert.deepEqual([await told(0), await chosen()], [[], ['loan', '']]);
  // Where nothing can be kept there are no points.
  await tell({ ...message, token: 'two' }); await tell({ type: 'menu', token: 'two', can: { ...ALL, draw: false } }); await page.getByRole('button', { name: 'Actual Size' }).click(); await page.mouse.move(...place('loan', 'book_id')); assert.equal(await shown('#end-right'), false);
});

test('the preview has neither menus nor points', options, async t => {
  const { page, head, place, count } = await open(t, { popup: true }); await page.mouse.click(...head('loan'), { button: 'right' }); await page.keyboard.press('Shift+F10'); await page.mouse.move(...place('loan', 'book_id'));
  assert.deepEqual([await count(), await page.locator('#end-right').isVisible()], [0, false]);
});

// ----- The host, with two sources that hold the same names
const shop = [wholeTable('shelf', 'id', 'label'), wholeTable('book', 'id', 'title'), wholeTable('loan', 'nr', 'book_id', 'shelf_id')];
async function host(t, text) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-diagram-')), file = path.join(folder, 'external-data-A.xml'), said = [], answers = [], run = [], posts = [], panels = []; if (text) fs.writeFileSync(file, text);
  let objects, diagrams, own; const settings = {};
  const window = rowWindow({ servers: Object.fromEntries(['a', 'b'].map(letter => [letter, { shown: ['shop'], schemas: { shop } }])), register(vscode, found) {
    own = found; vscode.workspace.isTrusted = true; vscode.Uri = { ...vscode.Uri, file: fsPath => ({ scheme: 'file', fsPath, path: `/${fsPath.replaceAll('\\', '/')}`, toString: () => `file:///${fsPath}` }) };
    vscode.workspace.getConfiguration = () => ({ get: (key, usual) => settings[key] ?? usual }); vscode.ViewColumn = { One: 1, Beside: -2 };
    vscode.window.showSaveDialog = async () => answers.shift(); vscode.window.showInformationMessage = async (message, ...actions) => { said.push([message, ...actions]); return answers.shift(); }; vscode.window.showErrorMessage = vscode.window.showWarningMessage = async message => { said.push([message]); };
    vscode.window.createWebviewPanel = (_type, title) => { const panel = { title, reveal() {}, onDidDispose() {}, dispose() {}, webview: { postMessage: message => { posts.push(message); }, onDidReceiveMessage: listener => { panel.receive = listener; return { dispose() {} }; } } }; panels.push(panel); return panel; };
    objects = createVirtualObjects(vscode, { sources: own.sources, memento: { get: () => undefined, update: async () => {} }, folder: () => folder }); own.tree.attachVirtualObjects(objects); own.database.databaseExplorerChildren = row => own.tree.getChildren(row);
    const explorerRows = createExplorerRows(vscode, { database: own.database, dbConnections: { list: () => own.rows, liveConsoles: { find: () => undefined, ofNode: () => undefined } } });
    explorerRows.reveal = async row => { run.push(['reveal', row.label]); return true; }; const state = new Map();
    own.database.isReadOnlySource = id => settings.readOnly === id; own.database.onDidChangeDatabase ??= () => ({ dispose() {} });
    diagrams = registerSchemaDiagrams({ workspaceState: { get: (key, usual) => state.get(key) ?? usual, update: async (key, value) => { state.set(key, value); } } }, vscode, { database: own.database, explorerRows, virtualObjects: objects });
  } });
  t.after(async () => { await diagrams.dispose(); objects.dispose(); window.close(); fs.rmSync(folder, { recursive: true, force: true }); });
  const execute = window.vscode.commands.executeCommand; window.vscode.commands.executeCommand = async (id, ...values) => { if (/^rocketbrain\.(?:db\.tree|sql)\./u.test(id)) { run.push([id, values[0]?.label ?? values[0], values[1]?.length]); return id === 'rocketbrain.sql.rowDocumentation' ? { title: values[0].label, rows: [['Table', values[0].label]], contents: [] } : undefined; } return execute(id, ...values); };
  await window.keep('a', 'b');
  const wait = async (type, from = 0) => { for (const end = Date.now() + 3000; Date.now() < end;) { const found = posts.slice(from).findLast(message => message.type === type); if (found) return found; await new Promise(resolve => setTimeout(resolve, 10)); } throw Error(`no ${type}`); };
  return { window, objects, diagrams, file, said, answers, run, posts, panels, settings, wait, folder, read: () => contentsOf(parseExternal(fs.readFileSync(file, 'utf8'))), sourceOf: letter => window.ids[letter], sent: message => panels.at(-1).receive(message), own };
}
const drawnEdges = message => message.diagram.edges.map(({ kind, child, parent, pairs }) => [kind, child, parent, ...pairs.map(pair => `${pair.child}:${pair.parent}`)]).sort();
const FILE = '<?xml version="1.0" encoding="UTF-8"?>\n<data><object-set><table path="shop.loan"><table path="shop.book" name="loan_book" from="book_id" to="id"/></table></object-set></data>\n';

test('the diagram has the keys of the file and of the rules, and drawing and removing one changes the file alone', async t => {
  const { window, file, said, answers, posts, wait, read, sent } = await host(t, FILE), row = await window.row('A', 'shop');
  await window.run('rocketbrain.schema.diagram', row); await sent({ type: 'ready' }); let shown = await wait('diagram'); const { can } = await wait('menu');
  assert.deepEqual(drawnEdges(shown), [['rule', 'loan', 'shelf', 'shelf_id:id'], ['virtual', 'loan', 'book', 'book_id:id']]);
  assert.deepEqual([can.canvas, can.draw, can.table.includes('modify'), can.view], [['newTable', 'newView', 'newVirtualView'], true, true, []]);
  // A key the file has already is refused, one that only a rule says is stored.
  await sent({ type: 'drawKey', token: shown.token, child: 'loan', column: 'book_id', parent: 'book', target: 'id' }); assert.match((await wait('error')).text, /loan\.book_id refers to book\.id already/u);
  let from = posts.length; await sent({ type: 'drawKey', token: shown.token, child: 'loan', column: 'shelf_id', parent: 'shelf', target: 'id' }); shown = await wait('diagram', from);
  assert.deepEqual([drawnEdges(shown), shown.keepPositions], [[['virtual', 'loan', 'book', 'book_id:id'], ['virtual', 'loan', 'shelf', 'shelf_id:id']], true]); assert.deepEqual(read().tables[0].keys.map(({ name, target }) => [name, target.join('.')]), [['loan_book', 'shop.book'], ['loan_shelf_fk', 'shop.shelf']]);
  // What the page asks for has to be there: a column that is not, and an edge that is none.
  from = posts.length; await sent({ type: 'drawKey', token: shown.token, child: 'loan', column: 'nothing', parent: 'shelf', target: 'id' }); await sent({ type: 'removeKey', token: shown.token, id: 'rule' }); assert.match((await wait('error', from)).text, /Only a virtual foreign key/u); assert.equal(read().tables[0].keys.length, 2);
  // Removing it tells what was done, and Undo brings it back.
  from = posts.length; said.length = 0; answers.push('Undo'); const drawn = shown.diagram.edges.find(item => item.parent === 'shelf'); await sent({ type: 'removeKey', token: shown.token, id: drawn.id });
  for (const end = Date.now() + 3000; read().tables[0].keys.length < 2 && Date.now() < end;) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(said, [['The virtual foreign key loan_shelf_fk was removed. The server was not changed.', 'Undo']]); await new Promise(resolve => setTimeout(resolve, 30));
  assert.deepEqual(posts.slice(from).filter(message => message.type === 'diagram').map(drawnEdges).map(edges => edges.map(([kind, , parent]) => `${kind} ${parent}`)), [['rule shelf', 'virtual book'], ['virtual book', 'virtual shelf']]);
  assert.deepEqual(read().tables[0].keys.map(({ name }) => name).sort(), ['loan_book', 'loan_shelf_fk']); assert.match(fs.readFileSync(file, 'utf8'), /<object-set>/u);
});

test('the rows of the menus run the commands of Database Explorer on the right row, and a read-only source offers fewer', async t => {
  const { window, run, wait, posts, sent, settings, sourceOf, said } = await host(t), row = await window.row('B', 'shop', 'tables', 'loan'); await window.run('rocketbrain.schema.diagram', row); await sent({ type: 'ready' }); const { token } = await wait('diagram'); await wait('menu');
  for (const act of ['modify', 'newForeignKey', 'editData', 'goToDdl', 'copyReference', 'findUsages', 'rename', 'reveal', 'documentation']) await sent({ type: 'row', token, act, name: 'loan' }); await sent({ type: 'row', token, act: 'newVirtualView' });
  const tree = act => [`rocketbrain.db.tree.${act}`, 'loan', 1]; assert.deepEqual(run, [tree('modify'), tree('newForeignKey'), tree('editData'), tree('goToDdl'), tree('copyReference'), tree('findUsages'), tree('rename'), ['reveal', 'loan'], ['rocketbrain.sql.rowDocumentation', 'loan', undefined], ['rocketbrain.sql.documentationPage', 'loan', undefined], ['rocketbrain.db.tree.newVirtualView', 'shop', 1]]);
  // Only what the menu can have is run.
  run.length = 0; let from = posts.length; await sent({ type: 'row', token, act: 'drop', name: 'loan' }); assert.match((await wait('error', from)).text, /cannot be done/u); await sent({ type: 'row', token, act: 'modify', name: 'nobody' }); await sent({ type: 'row', token: 'older', act: 'modify', name: 'loan' });
  settings.readOnly = sourceOf('b'); from = posts.length; await sent({ type: 'row', token, act: 'newColumn', name: 'loan' }); assert.match((await wait('error', from)).text, /cannot be done/u); await sent({ type: 'ready' }); const { can } = await wait('menu', from);
  assert.deepEqual([can.canvas, can.table, run, said], [['newVirtualView'], ['copyReference', 'findUsages', 'documentation', 'editData', 'goToDdl', 'reveal', 'rename'], [], []]);
});
