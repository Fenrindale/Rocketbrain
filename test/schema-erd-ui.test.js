'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserRuntime } = require('./helpers/browser-runtime');
const { buildDiagram, defaultLayout, nodeSize, card } = require('../src/db/schema-erd');
const { diagramHtml } = require('../src/db/schema-erd-view');
const { parseDiagramPng } = require('../src/db/schema-erd-vscode');

const runtime = browserRuntime();
const pk = { name: 'id', type: 'int', primaryKey: true, nullable: false };
const maliciousLookingName = '<img src=sample>';

function sample(focus) {
  return buildDiagram({
    database: 'fixture', tables: [
      { name: 'parent', kind: 'table', columns: [pk] },
      { name: 'child', kind: 'table', columns: [pk, { name: maliciousLookingName, type: 'int' }],
        foreignKeys: [{ name: 'related', referencedSchema: 'fixture', referencedTable: 'parent',
          columns: [{ name: maliciousLookingName, referencedColumn: 'id', ordinal: 1 }] }] }
    ], views: [], coverage: { foreignKeys: 'loaded' }
  }, { focus });
}

async function open(browser, message, viewport = { width: 1200, height: 850 }) {
  const page = await browser.newPage({ viewport });
  const errors = [], requests = [], sent = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => { requests.push(route.request().url()); return route.abort(); });
  await page.exposeFunction('hostMessage', value => sent.push(value));
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: value => window.hostMessage(value) }); });
  await page.setContent(diagramHtml('testlocaldiagram'));
  await page.evaluate(value => window.dispatchEvent(new MessageEvent('message', { data: value })), message);
  await page.waitForFunction(() => document.getElementById('diagram').dataset.zoom !== undefined);
  return { page, errors, requests, sent };
}

const zoomOf = page => page.locator('#diagram').getAttribute('data-zoom').then(Number);
const selectedOf = page => page.locator('#diagram').getAttribute('data-selected');
async function waitFor(sent, type) {
  const deadline = Date.now() + 5000;
  while (!sent.some(message => message.type === type) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 30));
  return sent.find(message => message.type === type);
}

test('a node is as wide as its texts and as high as its column rows, keys after a line', () => {
  const node = { name: 'orders', columns: [pk, { name: 'note', type: 'text' }, { name: 'total', type: 'decimal(10,2)' }] };
  assert.deepEqual(nodeSize(node), { width: 50 + Math.ceil(5 * 7.2) + Math.ceil(13 * 6.6), height: card.header + 6 + 3 * card.row + card.split });
  assert.equal(nodeSize(node, { keys: true, columns: false }).height, card.header + 6 + card.row);
  assert.equal(nodeSize(node, { keys: false, columns: false }).height, card.header);
  assert.equal(nodeSize({ name: 'x', columns: [] }).width, card.minWidth);
  assert.equal(nodeSize({ name: 'n'.repeat(90), columns: [] }).width, card.maxWidth);
});

test('the default layout keeps nodes of different sizes apart', () => {
  const tall = Array.from({ length: 30 }, (_, index) => ({ name: 'c' + index, type: 'int' }));
  const diagram = buildDiagram({ database: 'fixture', tables: [
    { name: 'a', kind: 'table', columns: tall }, { name: 'b', kind: 'table', columns: [pk] },
    { name: 'c', kind: 'table', columns: [pk, { name: 'a_very_long_column_name_for_width', type: 'varchar(255)' }] },
    { name: 'd', kind: 'table', columns: tall.slice(0, 3) }
  ], views: [], coverage: { foreignKeys: 'loaded' } });
  const boxes = defaultLayout(diagram).positions.map(position => ({ ...position, ...nodeSize(diagram.nodes.find(node => node.name === position.name)) }));
  for (const one of boxes) for (const other of boxes) {
    if (one === other) continue;
    const apart = one.x + one.width <= other.x || other.x + other.width <= one.x || one.y + one.height <= other.y || other.y + other.height <= one.y;
    assert.ok(apart, `${one.name} and ${other.name} overlap`);
  }
});

test('the diagram editor has the original toolbar, selects, drags, toggles groups, zooms and exports an image', {
  skip: runtime.skip, timeout: 30000
}, async () => {
  const diagram = sample('child'), layout = defaultLayout(diagram);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const { page, errors, requests, sent } = await open(browser, { type: 'diagram', token: 'test', diagram, layout, defaultLayout: layout, logicalAvailable: false });
    const names = await page.getByRole('toolbar', { name: 'Diagram' }).getByRole('button').evaluateAll(buttons => buttons.map(button =>
      [button.getAttribute('aria-label'), button.getAttribute('aria-pressed'), button.disabled]));
    assert.deepEqual(names, [
      ['Key columns', 'true', false], ['Columns', 'true', false], ['Virtual foreign keys', 'true', false], ['Comments', null, true],
      ['Zoom In', null, false], ['Zoom Out', null, false], ['Actual Size', 'false', false], ['Fit Content', null, false],
      ['Apply Current Layout', null, false], ['Auto Route Edges', null, true],
      ['Copy Diagram to Clipboard', null, true], ['Copy Selection to Clipboard', null, true], ['Export Diagram', null, false],
      ['Refresh Data Model', null, false], ['Open Diagrams Settings', null, true], ['Help', null, true]]);
    assert.equal(await page.locator('img').count(), 0);
    assert.equal(await selectedOf(page), '');
    assert.ok(await zoomOf(page) > 1, 'two small nodes are fitted larger than 1:1');

    await page.getByRole('button', { name: 'Actual Size' }).click();
    assert.equal(await zoomOf(page), 1);
    assert.equal(await page.getByRole('button', { name: 'Actual Size' }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Zoom In' }).click();
    assert.equal(await zoomOf(page), 1.25);
    assert.equal(await page.getByRole('button', { name: 'Actual Size' }).getAttribute('aria-pressed'), 'false');
    await page.getByRole('button', { name: 'Zoom Out' }).click();
    assert.equal(await zoomOf(page), 1);

    const canvas = await page.locator('#diagram').boundingBox(), scroll = await page.locator('#viewport').evaluate(view => [view.scrollLeft, view.scrollTop]);
    const at = (name, dx, dy) => {
      const position = layout.positions.find(item => item.name === name);
      return [canvas.x + position.x + dx - 0, canvas.y + position.y + dy - 0];
    };
    assert.deepEqual(scroll, [0, 0]);
    await page.mouse.click(...at('parent', 20, 10));
    assert.equal(await selectedOf(page), 'parent');
    await page.mouse.click(canvas.x + 5, canvas.y + 5);
    assert.equal(await selectedOf(page), '');

    // The child shows its other column, a line and its key: a click low in the node hits it until Columns hides that row.
    const low = at('child', 20, card.header + 6 + 2 * card.row);
    await page.mouse.click(...low);
    assert.equal(await selectedOf(page), 'child');
    await page.getByRole('button', { name: 'Columns', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Columns', exact: true }).getAttribute('aria-pressed'), 'false');
    await page.mouse.click(...low);
    assert.equal(await selectedOf(page), '');
    await page.getByRole('button', { name: 'Columns', exact: true }).click();

    // Drag the parent to the right; Apply Current Layout puts it back.
    const header = at('parent', 20, 10);
    await page.mouse.move(...header);
    await page.mouse.down();
    await page.mouse.move(header[0] + 60, header[1] + 40, { steps: 4 });
    await page.mouse.up();
    await page.mouse.click(canvas.x + 5, canvas.y + 5);
    await page.mouse.click(...header);
    assert.equal(await selectedOf(page), '');
    await page.mouse.click(header[0] + 60, header[1] + 40);
    assert.equal(await selectedOf(page), 'parent');
    await page.getByRole('button', { name: 'Apply Current Layout' }).click();
    await page.mouse.click(...header);
    assert.equal(await selectedOf(page), 'parent');

    // The original's diagram keys: = and - zoom.
    await page.locator('#viewport').focus();
    await page.keyboard.press('=');
    assert.equal(await zoomOf(page), 1.25);
    await page.keyboard.press('-');
    assert.equal(await zoomOf(page), 1);

    await page.mouse.dblclick(...at('child', 20, 10));
    assert.equal((await waitFor(sent, 'openTable')).name, 'child');

    await page.getByRole('button', { name: 'Export Diagram' }).click();
    const rows = await page.getByRole('menu', { name: 'Export Diagram' }).getByRole('menuitem').evaluateAll(items => items.map(item =>
      [item.querySelector('.label').textContent, item.getAttribute('aria-disabled') === 'true']));
    assert.deepEqual(rows, [['Open in Web Editor', true], ['Copy to Clipboard', true], ['Export to File', true], ['Export to Image…', false], ['Print…', true]]);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Export to Image…');
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('menu', { name: 'Export Diagram' }).isHidden(), true);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Export Diagram');
    await page.getByRole('button', { name: 'Export Diagram' }).click();
    await page.getByRole('menuitem', { name: 'Export to Image…' }).click();
    const png = parseDiagramPng((await waitFor(sent, 'exportPng')).image);
    const right = Math.max(...layout.positions.map(position => position.x + nodeSize(diagram.nodes.find(node => node.name === position.name)).width));
    assert.equal(png.width, right + card.margin + 40);
    assert.ok(png.data.length > 1000);

    await page.getByRole('button', { name: 'Refresh Data Model' }).click();
    assert.ok(await waitFor(sent, 'refresh'));
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  } finally { await browser.close(); }
});

test('the preview does not move nodes and Escape asks to close it; a stale diagram says so', {
  skip: runtime.skip, timeout: 20000
}, async () => {
  const diagram = sample('child'), layout = defaultLayout(diagram);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const { page, sent } = await open(browser, { type: 'diagram', token: 'preview', diagram, layout, defaultLayout: layout, popup: true, logicalAvailable: false });
    await page.getByRole('button', { name: 'Actual Size' }).click();
    const canvas = await page.locator('#diagram').boundingBox(), position = layout.positions.find(item => item.name === 'parent');
    const header = [canvas.x + position.x + 20, canvas.y + position.y + 10];
    await page.mouse.move(...header);
    await page.mouse.down();
    await page.mouse.move(header[0] + 60, header[1] + 40, { steps: 4 });
    await page.mouse.up();
    await page.mouse.click(...header);
    assert.equal(await selectedOf(page), 'parent');
    assert.match(await page.getByRole('status').textContent(), /Escape closes it/);
    await page.keyboard.press('Escape');
    assert.ok(await waitFor(sent, 'closePopup'));

    await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { type: 'stale', text: 'The connection changed.' } })));
    assert.equal(await page.locator('#notice').textContent(), 'The connection changed.');
    assert.equal(await page.locator('#toolbar').getAttribute('class'), 'stale');
  } finally { await browser.close(); }
});
