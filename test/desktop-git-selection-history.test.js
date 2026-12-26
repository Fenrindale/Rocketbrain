'use strict';

// The History for Selection window of Git (desktop/workbench/rocketbrainGitSelectionHistory.ts) in a browser; the diff editor of
// Code OSS is replaced by two texts and the rows are given as the extension makes them (test/git-selection-history.test.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'panel-border': '#2b2d30', descriptionForeground: '#868a91', 'editor-background': '#1e1f22', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#fff', 'list-inactiveSelectionBackground': '#2b2d30' };
const id = n => String(n).repeat(40);
// Newest first, as the extension gives them: the editor, a commit that left the lines alone, one that changed them, the first one.
const rows = [
  { id: 'local', parent: id(3), author: '', time: Date.UTC(2026, 0, 5, 9, 30), message: '[Current]', path: 'src/Sums.java', changed: true, block: { text: 'int one = 11;', from: 4 }, before: { text: 'int one = 10;', from: 4 } },
  { id: id(3), parent: id(2), author: 'Solo', time: Date.UTC(2026, 0, 4, 9), message: 'Words elsewhere', path: 'src/Sums.java', changed: false, block: { text: 'int one = 10;' }, before: { text: 'int one = 10;' } },
  { id: id(2), parent: id(1), author: 'Solo', time: Date.UTC(2026, 0, 3, 9), message: 'One is ten\n\nThe second line.', path: 'src/Sums.java', changed: true, block: { text: 'int one = 10;', from: 3 }, before: { text: 'int one = 1;', from: 3 } },
  { id: id(1), parent: null, author: 'Solo', time: Date.UTC(2026, 0, 2, 9), message: 'Start', path: 'src/Sums.java', changed: true, block: { text: 'int one = 1;', from: 3 }, before: null }];

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 792 } }), failures = [], css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  page.on('pageerror', error => failures.push(String(error)));
  await page.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px Segoe UI}${css}</style><div class="monaco-workbench rb-workbench" style="height:792px;position:relative"></div>`);
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainGitSelectionHistory'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text });
  await page.evaluate(given => {
    const root = document.querySelector('.monaco-workbench'); window.told = { steps: [], options: [], places: [], asked: [] };
    const dialogs = { root, closeDialog: undefined, menu: (point, label, entries) => { made.showRecordedMenu(root, point, label, entries); } };
    const host = {
      open: async (title, size) => { let end; const closed = new Promise(resolve => { end = resolve; }); told.window = { title, ...size }; return { root, focus() {}, close() { for (const part of root.querySelectorAll('.rb-gsh')) part.remove(); end(); }, closed }; },
      diff: (container, changed) => {
        const left = document.createElement('pre'), right = document.createElement('pre'); for (const one of [left, right]) { one.style.cssText = 'flex:1;margin:0;padding:8px'; container.style.display = 'flex'; container.append(one); } left.className = 'old'; right.className = 'now'; let count;
        return { show: async (one, other) => { told.shown = [one, other]; left.textContent = one.text ?? ''; right.textContent = other.text ?? ''; count = one.state === 'none' || other.state === 'none' ? undefined : one.text === other.text ? 0 : 1; changed(); }, clear() { left.textContent = right.textContent = ''; count = undefined; },
          layout() {}, options(value) { told.options.push(value); }, step(by) { told.steps.push(by); }, count: () => count, line: () => 1, find() {}, focus() {}, dispose() { told.disposed = true; } };
      },
      dialogs: () => dialogs, jump: async () => {}
    };
    const ask = name => row => told.asked.push([name, row.id.slice(0, 2)]);
    window.done = made.showGitSelectionHistory(host, { rows: given, date: time => new Date(time).toISOString().slice(0, 10), place: async (commit, file, text, near) => { told.places.push([commit.slice(0, 2), file, text, near]); return 7; },
      compare: ask('compare'), compareLocal: ask('local'), copy: ask('copy'), showInLog: ask('log'), affected: ask('affected') });
  }, rows);
  t.after(() => assert.deepEqual(failures, []));
  const until = async (read, wanted) => { let last; for (let turn = 0; turn < 150; turn++) { last = await read(); try { assert.deepEqual(last, wanted); return; } catch { await new Promise(resolve => setTimeout(resolve, 30)); } } assert.deepEqual(last, wanted); };
  const table = () => page.locator('.rb-gsh-row').evaluateAll(lines => lines.map(line => [...line.children].map(cell => cell.textContent).join(' | ') + (line.getAttribute('aria-selected') === 'true' ? ' *' : '')));
  const menu = () => page.getByRole('menu').first().locator('[role^=menuitem]').evaluateAll(items => items.map(item => item.textContent.trim() + (item.disabled ? ' (off)' : '')));
  return { page, until, table, menu, told: name => page.evaluate(key => told[key], name), side: name => page.locator(`pre.${name}`).textContent(), button: name => page.locator('.rb-gsh').getByRole('button', { name, exact: true }),
    titles: () => page.locator('.rb-lh-title').evaluateAll(boxes => boxes.map(box => box.hidden ? '' : box.textContent)), shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('History for Selection: the rows, Changes only, the sides and the row menu', { skip: runtime.skip }, async t => {
  const { page, until, table, menu, told, side, button, titles, shot } = await open(t);
  // IntelliJ IDEA 2026.3: the window of its own, the commits that changed the lines with the editor first, the first row chosen.
  await until(table, ['Local Changes | 2026-01-05 |  | [Current] *', '22222222 | 2026-01-03 | Solo | One is ten', '11111111 | 2026-01-02 | Solo | Start']);
  assert.deepEqual(await told('window'), { title: 'History for Selection', width: 1200, height: 792 });
  assert.equal(await page.getByRole('checkbox', { name: 'Changes only' }).isChecked(), true);
  assert.deepEqual([await side('old'), await side('now'), await titles()], ['int one = 10;', 'int one = 11;', [`Revision ${id(3)}`, 'Revision Local Changes']]);
  assert.deepEqual([await page.locator('.rb-lh-differences').textContent(), await page.locator('.rb-lh-note').isHidden()], ['1 difference', true]);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Revisions');
  assert.deepEqual((await told('shown')).map(one => [one.from, one.part]), [[4, true], [4, true]]);
  await shot('gsh-local');
  // A commit: beside its parent, with its whole message below; the first one stands alone.
  await page.keyboard.press('ArrowDown'); await until(() => side('old'), 'int one = 1;');
  assert.deepEqual([await side('now'), await titles(), await page.locator('.rb-gsh-message').textContent()], ['int one = 10;', [`Revision ${id(1)}`, `Revision ${id(2)}`], 'One is ten\n\nThe second line.']);
  await page.keyboard.press('ArrowDown'); await until(titles, ['', `Revision ${id(1)}`]);
  assert.deepEqual([await page.locator('.rb-lh-differences').textContent(), await button('Previous Difference (Shift+F7)').isHidden(), await button('Side-by-side viewer').isDisabled()], ['', true, true]);
  // Without Changes only: every commit of the file, the row kept; the lines of a commit that left them alone are looked for in it.
  await page.getByRole('checkbox', { name: 'Changes only' }).click();
  await until(table, ['Local Changes | 2026-01-05 |  | [Current]', '33333333 | 2026-01-04 | Solo | Words elsewhere', '22222222 | 2026-01-03 | Solo | One is ten', '11111111 | 2026-01-02 | Solo | Start *']);
  await page.locator('.rb-gsh-row').nth(1).click(); await until(() => page.locator('.rb-lh-note').isVisible(), true);
  assert.deepEqual([await page.locator('.rb-lh-differences').textContent(), await told('places')], ['No differences', [['22', 'src/Sums.java', 'int one = 10;', 4], ['33', 'src/Sums.java', 'int one = 10;', 4]]]);
  assert.deepEqual((await told('shown')).map(one => one.from), [7, 7]);
  await page.getByRole('button', { name: 'Hide', exact: true }).click(); assert.equal(await page.locator('.rb-lh-note').isHidden(), true);
  await shot('gsh-all');

  // The row menu of a commit; of the editor's row every entry is off.
  await page.locator('.rb-gsh-row').nth(2).click({ button: 'right' });
  assert.deepEqual(await menu(), ['Compare', 'Compare with Local', 'Show All Affected Files', 'Copy Revision Number', 'Show in Git Log']);
  await page.getByRole('menu').first().locator('[role^=menuitem]', { hasText: 'Compare with Local' }).click();
  await page.locator('.rb-gsh-row').nth(2).click({ button: 'right' }); await page.getByRole('menu').first().locator('[role^=menuitem]', { hasText: 'Show All Affected Files' }).click();
  await page.locator('.rb-gsh-row').nth(2).click({ button: 'right' }); await page.getByRole('menu').first().locator('[role^=menuitem]', { hasText: 'Show in Git Log' }).click();
  await page.locator('.rb-gsh-row').nth(0).click({ button: 'right' });
  assert.deepEqual(await menu(), ['Compare (off)', 'Compare with Local (off)', 'Show All Affected Files (off)', 'Copy Revision Number (off)', 'Show in Git Log (off)']);
  await page.keyboard.press('Escape'); await until(() => page.getByRole('menu').count(), 0);
  await page.locator('.rb-gsh-row').nth(2).click(); await page.keyboard.press('Control+d'); await page.keyboard.press('F7'); await page.keyboard.press('Shift+F7'); await page.keyboard.press('Alt+Shift+A');
  assert.deepEqual([await told('asked'), await told('steps')], [[['local', '22'], ['affected', '22'], ['log', '22'], ['compare', '22'], ['affected', '22']], [1, -1]]);
  // The gear has the settings of a difference, Align Changes without its mark.
  await button('Settings').click(); assert.deepEqual((await menu()).slice(0, 2), ['Align Changes In Side-by-Side Diff (off)', 'Synchronize Scrolling (off)']);
  assert.equal(await page.getByRole('menuitemcheckbox', { name: 'Align Changes In Side-by-Side Diff' }).getAttribute('aria-checked'), 'false');
  await page.getByRole('menu').first().locator('[role^=menuitem]', { hasText: 'Trim whitespaces' }).click(); assert.equal((await told('options')).at(-1).ignore, 'trim');
  await button('Unified viewer').click(); assert.equal((await told('options')).at(-1).columns, 1);
  // Escape closes the window; Changes only stays as it was left.
  await page.locator('.rb-gsh-rows').focus(); await page.keyboard.press('Escape'); await page.evaluate(() => done);
  assert.deepEqual([await told('disposed'), await page.locator('.rb-gsh').count()], [true, 0]);
});
