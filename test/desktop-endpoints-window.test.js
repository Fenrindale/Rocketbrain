'use strict';

// The Endpoints tool window of IntelliJ IDEA mode (desktop/workbench/rocketbrainEndpointsWindow.ts) in a browser: its filters,
// the view options behind the eye, the empty list and the part below. The host of the workbench is a stand-in here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const bundle = async more => (await esbuild.build({ stdin: { contents: "export * from './rocketbrainEndpointsWindow';", resolveDir: workbench, loader: 'ts' },
  bundle: true, write: false, ...more })).outputFiles[0].text;
let made;
const pure = async () => made ??= await (async () => { const module = { exports: {} }; new Function('module', 'exports', await bundle({ format: 'cjs', platform: 'node' }))(module, module.exports); return module.exports; })();
const titles = rows => rows.map(row => row === '-' ? '-' : row.caption ? `[${row.caption}]` : `${row.title}${row.checked ? ' ✓' : ''}${row.run ? '' : ' (off)'}`);

test('the filter lists hold the rows of IntelliJ IDEA, with All chosen and the others off', async () => {
  const { endpointsFilterRows } = await pure();
  assert.deepEqual(titles(endpointsFilterRows('Module', ['shop', 'web'])), ['All ✓', 'Select... (off)', 'External (off)', '-', 'shop (off)', 'web (off)']);
  assert.deepEqual(titles(endpointsFilterRows('Type', [])), ['All ✓', 'Select... (off)', '-', 'API Definition (off)']);
  assert.deepEqual(titles(endpointsFilterRows('Framework', [])), ['All ✓', 'Select... (off)', '-', 'AsyncAPI Specification (off)', 'OpenAPI Specification (off)']);
});

test('the view options start with the marks of IntelliJ IDEA and turn them', async () => {
  const { endpointsOptionRows } = await pure(), state = { compact: true, byModule: true, libraries: false, tests: false }, turned = [];
  const rows = endpointsOptionRows(state, name => turned.push(name));
  assert.deepEqual(titles(rows), ['[Layout]', 'Compact List Items ✓', 'Group by Module ✓', '[Filter]', 'Show From Libraries', 'Show From Tests']);
  assert.ok(rows.filter(row => row.title).every(row => row.stay));
  rows[4].run(); rows[5].run();
  assert.deepEqual(turned, ['libraries', 'tests']);
});

// Runs in the page: a pane like the one of Code OSS, the header of the tool window, and what the window asked of its host.
function stage() {
  const root = document.querySelector('.monaco-workbench'), store = new Map();
  window.log = []; window.menus = []; window.store = store;
  window.host = { root, run: async (command, ...args) => { log.push([command, ...args]); return command === 'rocketbrain.project.findModules' ? [{ name: 'shop' }, { name: 'web' }] : undefined; },
    menu: (point, label, entries) => menus.push({ label, rows: entries.map(row => row === '-' ? '-' : row.caption ? `[${row.caption}]` : `${row.title}${row.checked ? ' ✓' : ''}`), entries }),
    say: error => log.push(['error', String(error)]), read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value) };
}

async function open(t, saved, width = 520) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}</style>
    <div class="monaco-workbench rb-workbench"><div class="pane"><div class="pane-header"><h3 class="title-label">Endpoints</h3><div class="title-actions"></div><button class="rb-tool-header-options">Options</button><button class="hide">Hide</button></div>
    <div class="pane-body" style="position:relative;height:860px"></div></div></div>`);
  await page.addScriptTag({ content: await bundle({ format: 'iife', globalName: 'made' }) });
  await page.evaluate(stage);
  await page.evaluate(saved => {
    if (saved) store.set('rocketbrain.workbench.endpointsWindow.v1', saved);
    window.windowOf = made.createEndpointsWindow(host);
    const button = document.querySelector('.pane-header .rb-tool-header-options'), body = document.querySelector('.pane-body');
    window.draw = shown => windowOf.update(button, shown, () => body);
    draw(true);
  }, saved);
  return page;
}

test('the empty window has the filters, the search field, what a specification gives and the HTTP Client part', options, async t => {
  const page = await open(t);
  assert.deepEqual(await page.locator('.rb-ep-filter').allInnerTexts(), ['Module', 'Type', 'Framework']);
  assert.equal(await page.locator('.rb-ep-eye').getAttribute('aria-label'), 'Options');
  assert.equal(await page.getByRole('textbox', { name: 'Search' }).count(), 1);
  assert.deepEqual((await page.locator('.rb-ep-blank-line').allInnerTexts()).map(text => text.replace(/ /gu, ' ')),
    ['Add OpenAPI specifications to enable:', '— Search everywhere for URLs', '— Auto-completion for URLs', '— Auto-completion for request body', 'OpenAPI specifications']);
  assert.equal(await page.locator('.rb-ep-help .rb-ep-link').getAttribute('aria-disabled'), 'true');
  assert.deepEqual(await page.getByRole('tab').allInnerTexts(), ['HTTP Client', 'OpenAPI', 'Documentation', 'Examples']);
  assert.deepEqual(await page.getByRole('tab').evaluateAll(tabs => tabs.map(tab => [tab.getAttribute('aria-selected'), tab.disabled])), [['true', false], ['false', true], ['false', true], ['false', true]]);
  assert.equal(await page.locator('.rb-ep-lower-blank').innerText(), 'Select HTTP endpoints to view HTTP requests');
  // The filters and the search field keep one row each; the list takes the room above the part below.
  const [bar, search, list, lower] = await Promise.all(['.rb-ep-bar', '.rb-ep-search', '.rb-ep-list', '.rb-ep-lower'].map(part => page.locator(part).boundingBox()));
  assert.ok(bar.height <= 32 && search.height <= 32 && Math.abs(lower.height - 300) <= 1, JSON.stringify([bar, search, lower]));
  assert.ok(list.y >= search.y + search.height - 1 && lower.y >= list.y + list.height - 1 && list.height > 400, JSON.stringify(list));
  // The window's own header button stands before the header actions, and leaves when another window is drawn there.
  assert.deepEqual(await page.locator('.pane-header > *').evaluateAll(parts => parts.map(part => part.getAttribute('aria-label') ?? part.className)), ['title-label', 'title-actions', 'Configure OpenAPI Specifications…', 'rb-tool-header-options', 'hide']);
  await page.evaluate(() => draw(false));
  assert.equal(await page.getByRole('button', { name: 'Configure OpenAPI Specifications…' }).count(), 0);
});

// The installed 0.426.0 opened the window at the narrow width of the right side bar: the link took the gray of the text
// around it, HTTP Client broke onto two lines, and Examples and the eye were cut off at the right edge.
test('in a narrow window the link keeps its color and the filters and tabs keep one line', options, async t => {
  const page = await open(t, undefined, 256);
  const color = selector => page.locator(selector).first().evaluate(part => getComputedStyle(part).color);
  assert.notEqual(await color('.rb-ep-blank-line > .rb-ep-link'), await color('.rb-ep-gain'));
  assert.equal(await color('.rb-ep-blank-line > .rb-ep-link'), await color('.rb-ep-help .rb-ep-link'));
  const boxes = await page.getByRole('tab').evaluateAll(tabs => tabs.map(tab => tab.getBoundingClientRect().height));
  assert.ok(boxes.every(height => height <= 26), JSON.stringify(boxes));
  const [bar, eye] = await Promise.all(['.rb-ep-bar', '.rb-ep-eye'].map(part => page.locator(part).boundingBox()));
  assert.ok(eye.x + eye.width <= bar.x + bar.width + 0.5 && eye.width >= 20, JSON.stringify([bar, eye]));
  assert.equal(await page.locator('.rb-ep-lower-blank').evaluate(part => getComputedStyle(part).textAlign), 'center');
});

test('Configure OpenAPI Specifications… and the link open the OpenAPI Specifications page of Settings', options, async t => {
  const page = await open(t);
  await page.getByRole('button', { name: 'Configure OpenAPI Specifications…' }).click();
  await page.getByRole('button', { name: 'Add OpenAPI specifications' }).click();
  const page_ = { page: 'Languages & Frameworks > OpenAPI Specifications' };
  assert.deepEqual(await page.evaluate(() => log), [['rocketbrain.desktop.settingsDialog', page_], ['rocketbrain.desktop.settingsDialog', page_]]);
  await page.locator('.rb-ep-help .rb-ep-link').click();
  assert.equal((await page.evaluate(() => log)).length, 2, 'the help link opens nothing');
});

test('the Module list names the modules of the project; the eye keeps its marks', options, async t => {
  const page = await open(t, JSON.stringify({ libraries: true }));
  await page.locator('.rb-ep-filter', { hasText: 'Module' }).click();
  await page.waitForFunction(() => menus.length === 1);
  assert.deepEqual(await page.evaluate(() => menus[0].rows), ['All ✓', 'Select...', 'External', '-', 'shop', 'web']);
  await page.locator('.rb-ep-filter', { hasText: 'Framework' }).click();
  assert.deepEqual(await page.evaluate(() => [menus[1].label, menus[1].rows]), ['Framework', ['All ✓', 'Select...', '-', 'AsyncAPI Specification', 'OpenAPI Specification']]);
  await page.locator('.rb-ep-eye').click();
  assert.deepEqual(await page.evaluate(() => menus[2].rows), ['[Layout]', 'Compact List Items ✓', 'Group by Module ✓', '[Filter]', 'Show From Libraries ✓', 'Show From Tests']);
  await page.evaluate(() => menus[2].entries[1].run());
  assert.deepEqual(JSON.parse(await page.evaluate(() => store.get('rocketbrain.workbench.endpointsWindow.v1'))), { compact: false, byModule: true, libraries: true, tests: false });
});
