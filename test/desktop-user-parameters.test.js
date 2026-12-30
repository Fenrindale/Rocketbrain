'use strict';

// Settings > Database > Query Execution > User Parameters (desktop/workbench/rocketbrainUserParameters.ts) on a page of its own: the list
// with its buttons and keys, the open row, the tree of the languages, and what goes into the setting.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const patterns = require('../src/db/parameter-patterns');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: 'export const MenuRegistry = { getCommand: () => undefined }; export const CommandsRegistry = {};', loader: 'js' }));
} };
const build = format => esbuild.build({ stdin: { contents: "export * from './rocketbrainUserParameters';", resolveDir: workbench, loader: 'ts' }, plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', format, globalName: 'made' }).then(({ outputFiles }) => outputFiles[0].text);
let bundle; const script = async () => bundle ??= await build('iife');
const colors = { foreground: '#dfe1e5', 'panel-border': '#393b40', 'settings-textInputBorder': '#393b40', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', 'list-inactiveSelectionBackground': '#393b40', 'menu-background': '#2b2d30', 'menu-foreground': '#dfe1e5', 'menu-border': '#4e5157',
  'button-background': '#3574f0', 'button-foreground': '#fff', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'input-border': '#4e5157', 'inputValidation-errorBorder': '#db5c5c', focusBorder: '#3574f0', descriptionForeground: '#868a91', disabledForeground: '#5a5d63', 'textLink-foreground': '#6b9bfa', 'icon-foreground': '#ced0d6', 'terminal-ansiGreen': '#6aab73', 'editorError-foreground': '#f75464' };

/** saved: the setting. usable: false where a policy holds it. */
async function open(t, { saved, usable = true } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI"}.codicon{display:inline-block;min-width:16px}</style>
    <div class="monaco-workbench rb-workbench" style="height:800px"><div class="rb-clone-backdrop rb-settings-backdrop"><div class="rb-settings-dialog" style="display:flex;width:800px;height:700px"><div class="rb-settings-content" style="flex:1;min-width:0"></div></div></div></div>`);
  await page.addScriptTag({ content: await script() });
  await page.evaluate(([saved, usable]) => {
    Object.assign(window, { staged: 'nothing', state: {}, escaped: 0 }); document.querySelector('.rb-settings-backdrop').addEventListener('keydown', event => { if (event.key === 'Escape') window.escaped++; });
    window.draw = () => { const row = document.createElement('div'); row.className = 'rb-settings-field'; row.dataset.kind = 'templates'; row.append(made.createUserParameters(document, state, { usable, value: () => window.staged === 'nothing' ? saved ?? undefined : window.staged, stage: next => { window.staged = next; } })); document.querySelector('.rb-settings-content').replaceChildren(row); }; draw();
  }, [saved, usable]);
  const list = page.getByRole('listbox', { name: 'Parameter patterns:' }), rows = list.getByRole('option');
  return { page, list, rows, texts: () => rows.evaluateAll(all => all.map(row => row.querySelector('input:not([type=checkbox])') ? `[${row.querySelector('input').value}]` : [...row.children].map(cell => cell.textContent).join(' | '))),
    tool: name => page.getByRole('button', { name, exact: true }), tools: () => page.locator('.rb-parameter-tools button').evaluateAll(all => all.map(button => !button.disabled)), pattern: page.getByRole('textbox', { name: 'Pattern:' }), box: name => page.getByRole('checkbox', { name, exact: true }), link: page.locator('.rb-parameter-link'),
    staged: () => page.evaluate(() => window.staged === undefined ? null : window.staged), language: name => page.getByRole('treeitem', { name, exact: true }),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}
const usualRows = ['"#name#" | everywhere | XML', '"$a.b.c$?" | everywhere | All excl. SQL', '"#a.b.c#?" | everywhere | All excl. SQL', '"%(name)s" | everywhere | Python', '"%name" | everywhere | Java, PHP, Python', '":\'name\'" | everywhere | PostgreSQL', '"${name}" | everywhere', '"$(name)" | everywhere'];

test('the page and the extension know the same patterns and languages and read the setting alike', async () => {
  const module = { exports: {} }; new Function('module', 'exports', await build('cjs'))(module, module.exports); const { exports: page } = module;
  assert.deepEqual(page.userParameterStandard.map(({ pattern, languages }) => ({ pattern, ...languages && { languages: [...languages].sort() } })), patterns.STANDARD.map(({ pattern, languages }) => ({ pattern, ...languages && { languages: [...languages].sort() } })));
  assert.deepEqual([page.userParameterHosts.map(([id]) => id).sort(), page.userParameterDialects.map(([id]) => id).sort()], [[...patterns.HOSTS].sort(), [...patterns.DIALECTS].sort()]); assert.equal(page.userParameterPatternsKey, `${patterns.SECTION}.patterns`);
  for (const value of [[], [{ pattern: 'a' }, { pattern: '' }, {}, null, { pattern: 'b', scripts: false, languages: ['java', 'java', 'cobol', 'sql'] }], [{ pattern: 'x'.repeat(501) }, { pattern: 'x\0' }]]) assert.deepEqual(page.readUserParameterPatterns(value), patterns.readPatterns(value));
  const [first, ...others] = page.readUserParameterPatterns(undefined); assert.equal(page.writeUserParameterPatterns([first, ...others]), undefined, 'those of the start are not written');
  assert.deepEqual(page.writeUserParameterPatterns([{ ...first, literals: false }, { pattern: '', scripts: true, literals: true }]), [{ pattern: '#(\\w+)#', scripts: true, literals: false, languages: ['xml'] }]);
  // SQL is all of its dialects, and with every language there is no list.
  const { toggleUserParameterLanguage: toggle, userParameterLanguages: words } = page, noJava = toggle(undefined, 'java'); assert.ok(!noJava.includes('java') && noJava.includes('sql')); assert.equal(toggle(noJava, 'java'), undefined); assert.deepEqual(toggle(undefined, 'languages'), []);
  const noOracle = toggle(['sql'], 'oracle'); assert.equal(noOracle.length, patterns.DIALECTS.length - 1); assert.deepEqual(toggle(noOracle, 'oracle'), ['sql']); assert.deepEqual([words({}), words({ languages: [] }), words({ languages: ['sql'] }), words({ languages: ['mysql', 'java'] })], ['All languages', 'No languages', 'SQL', 'Java, MySQL']);
});

test('the eight patterns of the start can be turned off and moved, but neither changed nor removed', options, async t => {
  const f = await open(t), { page } = f; await f.shot('params-page'); assert.deepEqual(await f.texts(), usualRows); assert.deepEqual(await f.tools(), [true, false, false, false]);
  await f.rows.nth(0).click(); assert.deepEqual(await f.tools(), [true, false, false, true]); assert.deepEqual([await f.pattern.inputValue(), await f.pattern.isEditable(), await f.link.isDisabled(), await f.link.textContent()], ['#(\\w+)#', false, true, 'XML']); await f.shot('params-first');
  await f.box('In scripts').uncheck(); await page.keyboard.press('Alt+ArrowDown'); assert.deepEqual((await f.texts()).slice(0, 2), [usualRows[1], '[#(\\w+)#]']);
  const staged = await f.staged(); assert.deepEqual([staged.length, staged[1]], [8, { pattern: '#(\\w+)#', scripts: false, literals: true, languages: ['xml'] }]);
  await f.list.focus(); await page.keyboard.press('ArrowDown'); assert.deepEqual((await f.texts()).slice(1, 3), ['"#name#" | in literals | XML', `[${patterns.STANDARD[2].pattern}]`]);
  await page.keyboard.press('Alt+Delete'); assert.equal((await f.texts()).length, 8, 'those of the start stay');
  // Drawn anew, as when another page was open, the row is chosen still. Back at their places they are not written.
  await page.evaluate(() => draw()); assert.equal((await f.texts())[2], `[${patterns.STANDARD[2].pattern}]`); await f.rows.nth(1).click(); await f.box('In scripts').check(); await f.tool('Up').click(); assert.equal(await f.staged(), null); assert.equal(await f.tool('Up').isEnabled(), false);
  await f.rows.nth(7).click(); assert.deepEqual(await f.tools(), [true, false, true, false]); assert.equal(await f.link.textContent(), 'All languages'); await f.box('In scripts').uncheck(); await f.box('In literals').uncheck(); await f.rows.nth(6).click(); assert.equal((await f.texts())[7], '"$(name)" | disabled');
});

test('a pattern of its own is written into its row, with the languages of the tree', options, async t => {
  const f = await open(t), { page } = f; await f.list.focus(); await page.keyboard.press('Alt+Insert'); assert.deepEqual([await f.rows.count(), await f.box('In scripts').isChecked(), await f.box('In literals').isChecked()], [9, false, true]); assert.equal(await f.staged(), null, 'one without a text is not kept');
  await page.keyboard.type('&(\\w+'); assert.equal(await f.pattern.getAttribute('aria-invalid'), 'true'); await f.shot('params-wrong'); await page.keyboard.type(')'); assert.equal(await f.pattern.getAttribute('aria-invalid'), null); await f.box('In scripts').check();
  await f.link.click(); await f.shot('params-languages'); const checked = name => f.language(name).getAttribute('aria-checked'); assert.deepEqual([await checked('Languages'), await checked('SQL'), await checked('Oracle')], ['true', 'true', 'true']);
  // The box of the first row clears all, the one of SQL takes its dialects; the keys do the same.
  await f.language('Languages').locator('.rb-parameter-language-box').click(); assert.deepEqual((await f.staged()).at(-1).languages, []); await f.language('SQL').locator('.rb-parameter-language-box').click(); assert.deepEqual([await f.link.textContent(), await checked('Languages'), await checked('MySQL')], ['SQL', 'mixed', 'true']);
  await page.keyboard.press('ArrowLeft'); assert.equal(await f.language('Oracle').count(), 0); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press(' '); assert.equal(await checked('Apache Derby'), 'false'); assert.equal(await checked('SQL'), 'mixed'); await page.keyboard.press(' '); await f.shot('params-sql');
  await page.keyboard.press('Escape'); assert.deepEqual([await page.locator('.rb-parameter-languages').count(), await page.evaluate(() => [window.escaped, document.activeElement.className])], [0, [0, 'rb-parameter-link']], 'Escape closes the tree and not the dialog');
  assert.deepEqual((await f.staged()).at(-1), { pattern: '&(\\w+)', scripts: true, literals: true, languages: ['sql'] }); await f.rows.nth(0).click(); assert.equal((await f.texts()).at(-1), '&(\\w+) | everywhere | SQL'); await f.shot('params-own');
  // A press outside closes the tree too. Remove takes the row away, and nothing is left to write.
  await f.rows.nth(8).click(); await f.link.click(); await page.locator('.rb-parameter-label').click({ position: { x: 5, y: 5 } }); assert.equal(await page.locator('.rb-parameter-languages').count(), 0); await f.tool('Remove').click(); assert.deepEqual([await f.rows.count(), await f.staged()], [8, null]);
});

test('a policy leaves the patterns to be read only, and an empty setting has none', options, async t => {
  const f = await open(t, { saved: [{ pattern: '@@(\\w+)' }], usable: false }); await f.rows.nth(0).click(); assert.deepEqual([await f.tools(), await f.pattern.isEnabled(), await f.box('In scripts').isEnabled(), await f.link.isEnabled()], [[false, false, false, false], false, false, false]);
  const empty = await open(t, { saved: [] }); assert.deepEqual([await empty.rows.count(), await empty.tools()], [0, [true, false, false, false]]); await empty.tool('Add').click(); await empty.page.keyboard.type('%(\\w+)%'); assert.deepEqual(await empty.staged(), [{ pattern: '%(\\w+)%', scripts: false, literals: true }]);
});
