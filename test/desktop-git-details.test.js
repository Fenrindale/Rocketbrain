'use strict';

// The smaller parts of the Git windows that 0.599.0 added (docs/desktop-05990-git-details.md), on a page with a real repository behind it.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const graph = require('../src/vcs/git-log-graph');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');

const runtime = browserRuntime();
const wait = { skip: runtime.skip, timeout: 300000 };

async function open(t, item, options = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(60000);
  const opened = await openGitWindow(page, { root: item.root, ...options }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  const until = (run, argument) => page.waitForFunction(run, argument, { timeout: 60000 });
  const texts = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(node => node.textContent.trim()), selector);
  // The rows of the open menu: - stands before one that is off, * before one that is checked.
  const menu = () => page.$$eval('.rb-tool-window-context-menu [role^=menuitem]', list => list.filter(node => node.getClientRects().length).map(node => { const copy = node.cloneNode(true); for (const key of copy.querySelectorAll('kbd, .rb-tool-window-context-key, .rb-tool-window-context-shortcut')) key.remove(); return `${node.disabled ? '-' : ''}${copy.textContent.trim()}`; }));
  const entry = title => page.locator('.rb-tool-window-context-menu [role^=menuitem]', { hasText: title }).last();
  const dialog = title => page.getByRole('dialog', { name: title, exact: true }), press = (title, name) => dialog(title).getByRole('button', { name, exact: true }).click();
  const noted = title => until(title => window.notes.some(note => note.title === title), title), note = title => page.evaluate(title => window.notes.findLast(one => one.title === title), title);
  const row = text => page.locator('.rb-gitw-commit', { hasText: text }).first(), titles = () => texts('.rb-gitw-commit .rb-gitw-title');
  const ask = (op, details = {}) => page.evaluate(([op, details]) => window.gitRequest({ op, key: window.shown.repo().key, ...details }).then(answer => { if (answer.error) throw Error(answer.error); return answer.value; }), [op, details]);
  return { ...opened, page, until, texts, menu, entry, dialog, press, noted, note, row, titles, ask };
}

test('of a straight part of the history only the two ends stay, and what has a name stays as well', () => {
  const line = (id, ...parents) => ({ id, parents });
  const commits = [line('m', 'f2', 'd'), line('f2', 'f1'), line('f1', 'f0'), line('f0', 'b'), line('d', 'c'), line('c', 'b'), line('b', 'a'), line('a', 's'), line('s')];
  const shown = graph.collapseLinear(commits);
  // f2 and f0 end the left side, d and c the right one, b and s what both come from.
  assert.deepEqual(shown.map(({ id, parents, gaps }) => [id, parents.join(' '), (gaps ?? []).map(Number).join('')]), [['m', 'f2 d', '00'], ['f2', 'f0', '1'], ['f0', 'b', '0'], ['d', 'c', '0'], ['c', 'b', '0'], ['b', 's', '1'], ['s', '', '']]);
  assert.deepEqual(graph.collapseLinear(commits, id => id === 'f1').map(({ id }) => id), ['m', 'f2', 'f1', 'f0', 'd', 'c', 'b', 's']);
  const short = [line('x', 'y'), line('y')]; assert.equal(graph.collapseLinear(short), short);
});

test('the log collapses linear branches, finds a commit inside of one, and its titles have links', wait, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': '1\n' }); const plan = await item.commit('Plan the shop', { 'a.txt': '2\n' });
  await item.commit('SHOP-12 Open the shop', { 'a.txt': '3\n' }); await item.commit('Paint it', { 'a.txt': '4\n' }); await item.commit('fixup! Plan the shop', { 'a.txt': '5\n' }); await item.commit('Close', { 'a.txt': '6\n' });
  const opened = await open(t, item, { settings: { issueNavigation: [{ issueRegexp: 'SHOP-(\\d+)', linkRegexp: 'https://issues.example.com/$0' }] } }), { page, menu, entry, until, titles, calls, row } = opened;
  assert.deepEqual(await titles(), ['Close', 'fixup! Plan the shop', 'Paint it', 'SHOP-12 Open the shop', 'Plan the shop', 'Start']);
  assert.deepEqual(await page.$$eval('.rb-gitw-title-link', list => list.map(node => [node.textContent, node.title])), [['fixup!', 'Go to the commit that this one is for'], ['SHOP-12', 'https://issues.example.com/SHOP-12']]);
  // A link opens with a whole press on it, and chooses its row first.
  await page.locator('.rb-gitw-title-link', { hasText: 'SHOP-12' }).click();
  for (let wait = 0; wait < 50 && !calls.some(call => call[0] === 'openExternal'); wait++) await new Promise(done => setTimeout(done, 100));
  assert.deepEqual(calls.filter(call => call[0] === 'openExternal'), [['openExternal', 'https://issues.example.com/SHOP-12']]);
  const chosen = () => page.evaluate(() => [...document.querySelectorAll('.rb-gitw-commit[aria-selected=true] .rb-gitw-title')].map(node => node.textContent));
  assert.deepEqual(await chosen(), ['SHOP-12 Open the shop']);
  await page.locator('.rb-gitw-title-link', { hasText: 'fixup!' }).click(); await until(() => document.querySelector('.rb-gitw-commit[aria-selected=true] .rb-gitw-title')?.textContent === 'Plan the shop');
  // Collapse: the two ends of the line, with a gap between them.
  await page.click('.rb-gitw-main [aria-label="Sort"]');
  assert.ok((await menu()).some(title => title === 'Collapse Linear Branches'), String(await menu())); await entry('Collapse Linear Branches').click();
  await until(() => document.querySelectorAll('.rb-gitw-commit').length === 2); assert.deepEqual(await titles(), ['Close', 'Start']);
  // A commit that is inside comes back with the whole line.
  await page.evaluate(commit => window.shown.showCommit({ commit }), plan); await until(() => document.querySelectorAll('.rb-gitw-commit').length === 6); await until(() => document.querySelector('.rb-gitw-commit[aria-selected=true] .rb-gitw-title')?.textContent === 'Plan the shop');
  await row('Close').click();
});

test('the GPG Signature column tells of the signed commits in sight, in the log and in a history', wait, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': '1\n' }); await item.commit('Later', { 'a.txt': '2\n' });
  const opened = await open(t, item), { page, until, entry } = opened;
  // No key is made for a test: the answer stands for that of Git.
  await page.evaluate(() => { const { request } = window.host; window.signed = []; window.host.request = async (op, details) => { if (op !== 'signatures') return request(op, details); window.signed.push(details.ids.length); return { [details.ids[0]]: { state: 'G', signer: 'Solo <solo@example.invalid>', key: 'ABCD' } }; }; });
  assert.equal(await page.locator('.rb-gitw-signed').count(), 0);
  await page.click('.rb-gitw-main [aria-label="View Options"]'); await entry('Columns').hover(); await entry('GPG Signature').click();
  await until(() => document.querySelector('.rb-gitw-signed .codicon-verified-filled'));
  assert.deepEqual(await page.$$eval('.rb-gitw-signed', list => list.map(node => node.title)), ['Good signature\nSolo <solo@example.invalid>\nABCD', '']); assert.deepEqual(await page.evaluate(() => window.signed), [2]);
  await page.evaluate(() => window.shown.showHistory({ file: 'a.txt', id: null })); await until(() => document.querySelectorAll('.rb-gitw-history .rb-gitw-commit').length === 2); assert.equal(await page.locator('.rb-gitw-history .rb-gitw-signed').count(), 0);
});

test('Show Details of a History tab puts the details of the commit below the list', wait, async t => {
  const item = await repository(t); await item.commit('Start\n\nThe first one', { 'a.txt': '1\n' }); await item.commit('Later', { 'a.txt': '2\n', 'b.txt': '2\n' });
  const { page, until, entry, row } = await open(t, item);
  await page.evaluate(() => window.shown.showHistory({ file: 'a.txt', id: null })); await until(() => document.querySelectorAll('.rb-gitw-history .rb-gitw-commit').length === 2);
  const about = '.rb-gitw-history-tab .rb-gitw-about'; assert.equal(await page.locator(about).isVisible(), false);
  await page.locator('.rb-gitw-history-tab button[aria-label="View Options"]').click(); await entry('Show Details').click();
  await until(about => /Later/.test(document.querySelector(about).textContent), about); assert.equal(await page.locator(`${about} .rb-gitw-files`).isVisible(), false);
  const boxes = await page.evaluate(about => [document.querySelector('.rb-gitw-history-tab .rb-gitw-table'), document.querySelector(about), document.querySelector(`${about} .rb-gitw-details`)].map(node => { const { top, bottom, height } = node.getBoundingClientRect(); return { top, bottom, height }; }), about);
  assert.ok(boxes[0].bottom <= boxes[1].top && boxes[1].height > 100 && boxes[2].height > 100, JSON.stringify(boxes));
  await row('Start').click(); await until(about => /The first one/.test(document.querySelector(about).textContent), about);
});

test('branches are compared in a tab of the editor, a branch and the working tree in the Changes window', wait, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': '1\n' }); item.git('branch', 'quiet'); await item.commit('Later', { 'a.txt': '2\n' });
  const { page, until, entry, calls, titles } = await open(t, item);
  await page.evaluate(() => {
    const { run } = window.host; window.shutTabs = 0;
    window.host.run = async (command, content) => { if (command !== 'rocketbrain.desktop.gitEditor') return run(command, content); window.content = content; const box = document.createElement('div'); box.className = 'rb-gitw rb-gitw-editor'; box.style.cssText = 'position:fixed;left:420px;top:460px;width:880px;height:400px;z-index:5'; box.append(content.node); document.querySelector('.monaco-workbench').append(box); content.show(); return () => { window.shutTabs++; box.remove(); content.dispose(); }; };
  });
  const branch = () => page.locator('.rb-gitw-branches .rb-gitw-text', { hasText: 'quiet' }).first();
  await branch().click({ button: 'right' }); await entry("Compare with 'main'").click(); await until(() => document.querySelectorAll('.rb-gitw-editor .rb-gitw-commit').length === 1);
  assert.deepEqual(await page.evaluate(() => [window.content.title, window.content.icon]), ['Compare: quiet and main', 'git-branch']); assert.equal(await page.locator('.rb-gitw-tabs [role=tab]', { hasText: 'Compare' }).count(), 0);
  // It follows the repository, and is closed with the window.
  await item.commit('Still later', { 'a.txt': '3\n' }); await page.evaluate(() => window.shown.reload()); await until(() => document.querySelectorAll('.rb-gitw-editor .rb-gitw-commit').length === 2);
  await branch().click({ button: 'right' }); await entry('Show Diff with Working Tree').click();
  for (let wait = 0; wait < 50 && !calls.some(call => call[0] === 'affected'); wait++) await new Promise(done => setTimeout(done, 100));
  assert.deepEqual(calls.filter(call => call[0] === 'affected'), [['affected', { kind: 'difference', left: 'quiet', under: '', title: 'Changes Between quiet and Current Working Tree' }]]);
  await page.evaluate(() => window.shown.dispose()); assert.equal(await page.evaluate(() => window.shutTabs), 1); assert.ok(await titles());
});

test('Show Repository at Revision shows the files of a commit in the Repositories window, with a tab for each commit', wait, async t => {
  const item = await repository(t); const first = await item.commit('Start', { 'a.txt': '1\n', 'src/App.java': 'class App {}\n' }), second = await item.commit('Later', { 'a.txt': '2\n', 'src/App.java': null });
  const { page, until, entry, calls, menu, texts, row } = await open(t, item);
  await page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench'), box = document.createElement('div'); box.className = 'part beside'; box.style.cssText = 'right:auto;width:420px;z-index:6';
    box.innerHTML = '<div class="composite title"><div class="title-label">Repositories</div><button class="options">⋮</button></div><div class="pane"><div class="pane-body"></div></div>'; root.append(box); window.states = [];
    window.repositories = gitw.createGitChangesWindow({ root, label: 'Repositories', project: () => 'shop', make: kind => window.shown.details(kind), difference: (left, under) => window.shown.difference(left, under), repository: id => window.shown.repository(id), history() {}, show: async () => undefined, hide: () => window.states.push('hide'), opened: open => window.states.push(open) });
    window.repositories.header(box.querySelector('.options'), true); window.repositories.attach(box.querySelector('.pane-body')); window.host.affected = request => void window.repositories.open(request);
  });
  const tabs = () => page.$$eval('.beside [role=tab]', list => list.map(node => `${node.getAttribute('aria-selected') === 'true' ? '*' : ''}${node.getAttribute('aria-label')}`)), names = () => texts('.beside .rb-gitw-row .rb-gitw-text'), at = id => `shop at ${id.slice(0, 8)}`;
  await row('Start').click({ button: 'right' }); await entry('Show Repository at Revision').click(); await until(() => document.querySelectorAll('.beside .rb-gitw-row').length === 2);
  assert.deepEqual([await tabs(), await names()], [[`*${at(first)}`], ['src', 'a.txt']]);
  await page.locator('.beside .rb-gitw-row', { hasText: 'src' }).locator('.rb-gitw-twisty').click(); await until(() => document.querySelectorAll('.beside .rb-gitw-row').length === 3); assert.deepEqual(await names(), ['src', 'App.java', 'a.txt']);
  await page.locator('.beside .rb-gitw-row', { hasText: 'src' }).click({ button: 'right' }); assert.deepEqual(await menu(), ['-Compare with Local']); await page.keyboard.press('Escape');
  await page.locator('.beside .rb-gitw-row', { hasText: 'a.txt' }).click({ button: 'right' }); assert.deepEqual(await menu(), ['Jump to Source', 'Compare with Local']); await page.keyboard.press('Escape');
  await page.locator('.beside .rb-gitw-row', { hasText: 'App.java' }).dblclick();
  for (let wait = 0; wait < 50 && !calls.some(call => JSON.stringify(call).includes('App.java')); wait++) await new Promise(done => setTimeout(done, 100)); assert.ok(calls.some(call => JSON.stringify(call).includes(first)), JSON.stringify(calls));
  // Another commit has a tab of its own; the same one comes back to its tab.
  await row('Later').click({ button: 'right' }); await entry('Show Repository at Revision').click(); await until(() => document.querySelectorAll('.beside [role=tab]').length === 2); await until(() => document.querySelectorAll('.beside .rb-gitw-row').length === 1);
  assert.deepEqual([await tabs(), await names()], [[at(first), `*${at(second)}`], ['a.txt']]);
  await row('Start').click({ button: 'right' }); await entry('Show Repository at Revision').click(); await until(() => document.querySelectorAll('.beside .rb-gitw-row').length === 3); assert.deepEqual(await tabs(), [`*${at(first)}`, at(second)]);
  await page.locator('.beside .rb-terminal-tab-close').first().click(); assert.deepEqual(await tabs(), [`*${at(second)}`]); await page.evaluate(() => window.repositories.closeAll()); assert.deepEqual([await tabs(), await page.evaluate(() => window.states)], [[], [true, true, false, 'hide']]);
});
