'use strict';

// The changelists of the Commit tool window (desktop/workbench/rocketbrainGitChangelists.ts and rocketbrainGitBranches.ts;
// docs/desktop-04570-commit-changelists.md): their rows, the menu, the windows and the keys, over a repository on disk.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
const options = { skip: runtime.skip, timeout: 180000 };
// log: the Git window stays in the pane.
async function open(t, { mode = 'java', log = false } = {}) {
  const item = await repository(t);
  await item.commit('Start', { 'src/Lamp.java': 'class Lamp {}\n', 'src/Room.java': 'class Room {}\n', 'web/index.html': '<p>\n' });
  const write = (name, text) => { fs.mkdirSync(path.dirname(path.join(item.root, name)), { recursive: true }); fs.writeFileSync(path.join(item.root, name), text); };
  write('src/Lamp.java', 'class Lamp { int watts; }\n'); write('src/Room.java', 'class Room { int seats; }\n'); write('Loose.txt', 'loose\n');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); }
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: item.root, mode }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  if (!log) await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown, () => window.opened); window.committing.header(title, true); window.committing.attach(body);
  });
  // One look at the page: $$eval finds the nodes first and reads them in a second step, when the window may have drawn new ones.
  const texts = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(node => node.textContent.trim()), selector);
  // Every row: its name, its count or folder, * when it is bold, [x] or [ ] for its box.
  const rows = () => page.evaluate(() => [...document.querySelectorAll('.rb-gitc-page .rb-gitw-row')].map(row => { const box = row.querySelector('.rb-gitw-check'), text = row.querySelector('.rb-gitw-text');
    return `${box ? box.checked ? '[x]' : '[ ]' : ''}${Number(getComputedStyle(text).fontWeight) > 500 ? '*' : ''}${text.textContent}${row.querySelector('.rb-gitw-detail') ? ` ${row.querySelector('.rb-gitw-detail').textContent}` : ''}`; }));
  const until = async wanted => { let now; for (let wait = 0; wait < 100; wait++) { now = await rows(); if (JSON.stringify(now) === JSON.stringify(wanted)) return; await page.waitForTimeout(100); } assert.deepEqual(now, wanted); };
  const row = name => page.locator('.rb-gitc-page .rb-gitw-row', { has: page.locator(`.rb-gitw-text span:text-is("${name}")`) }).first();
  // The rows of the menu: - for one that cannot be used, > for a submenu, with the key behind it.
  const menu = () => page.$$eval('.rb-tool-window-context-menu [role^=menuitem]', list => list.filter(node => node.getClientRects().length).map(node =>
    `${node.disabled ? '-' : ''}${node.textContent}${node.getAttribute('aria-haspopup') ? ' >' : ''}${node.hasAttribute('aria-keyshortcuts') ? ` ${node.getAttribute('aria-keyshortcuts')}` : ''}`));
  const entry = name => page.locator('.rb-tool-window-context-menu [role^=menuitem]', { hasText: name }).first();
  const choose = async (name, title) => { await row(name).click({ button: 'right' }); await entry(title).click(); };
  const dialog = () => page.evaluate(() => { const box = document.querySelector('.rb-gitd'); return box && { title: box.querySelector('.rb-dialog-title').textContent, name: box.querySelector('input.rb-dialog-input')?.value, comment: box.querySelector('textarea')?.value,
    active: (node => node && [node.checked, node.disabled])(box.querySelector('input[type=checkbox]')), ok: !box.querySelector('.rb-dialog-primary').disabled, badge: !!box.querySelector('.rb-gitd-list-new:not([hidden])'), help: !!box.querySelector('.rb-dialog-help') }; });
  const ok = async () => { await page.click('.rb-gitd .rb-dialog-primary'); await page.waitForSelector('.rb-gitd', { state: 'detached' }); };
  const lists = () => page.evaluate(() => window.gitRequest({ op: 'changes', key: window.shown.repo().key }).then(answer => answer.value.lists.map(list => `${list.active ? '*' : ''}${list.name}${list.comment ? ` (${list.comment})` : ''}: ${[...list.paths].sort().join(' ')}`)));
  if (!log) await until(['[ ]*Changes 2 files', '[ ]Lamp.java src', '[ ]Room.java src', '[ ]Unversioned Files 1 file']);
  return { ...item, ...opened, page, write, texts, rows, until, row, menu, entry, choose, dialog, ok, lists, message: () => page.$eval('.rb-gitc-message', node => node.value) };
}

test('changes stand in changelists that are made, filled, changed and deleted', options, async t => {
  const { page, until, rows, row, choose, dialog, ok, lists, entry, menu, message, write } = await open(t);
  // New Changelist: a name that is free, and OK while it is.
  await choose('Lamp.java', 'New Changelist…');
  assert.deepEqual(await dialog(), { title: 'New Changelist', name: 'New changelist', comment: '', active: [false, false], ok: true, badge: false, help: true });
  await page.keyboard.type('changes');
  assert.deepEqual([(await dialog()).ok, await page.$eval('.rb-gitd input.rb-dialog-input', node => node.title)], [false, 'Another changelist has this name']);
  await page.fill('.rb-gitd input.rb-dialog-input', 'Lamps'); await page.fill('.rb-gitd textarea', 'Brighter lamps'); await ok();
  // An empty list has its name only, and stands below the active one, which alone is bold.
  await until(['[ ]*Changes 2 files', '[ ]Lamp.java src', '[ ]Room.java src', 'Lamps', '[ ]Unversioned Files 1 file']);
  // Move to Another Changelist: the other list with its comment; a name of no list is marked New.
  await row('Lamp.java').click(); await page.keyboard.press('Alt+Shift+KeyM');
  assert.deepEqual(await dialog(), { title: 'Move to Another Changelist', name: 'Lamps', comment: 'Brighter lamps', active: [false, false], ok: true, badge: false, help: true });
  await page.fill('.rb-gitd input.rb-dialog-input', 'Rooms');
  assert.deepEqual([(await dialog()).badge, (await dialog()).comment], [true, '']);
  await page.keyboard.press('ArrowDown'); assert.deepEqual(await menu(), ['Lamps']);
  await entry('Lamps').click(); assert.deepEqual([(await dialog()).name, (await dialog()).badge, (await dialog()).comment], ['Lamps', false, 'Brighter lamps']);
  await ok();
  // The tree shows the move when the window closes, before the changes are read again (0.458.0 installed: 1.2 s later).
  assert.deepEqual(await rows(), ['[ ]*Changes 1 file', '[ ]Room.java src', '[ ]Lamps 1 file', '[ ]Unversioned Files 1 file']);
  await until(['[ ]*Changes 1 file', '[ ]Room.java src', '[ ]Lamps 1 file', '[ ]Unversioned Files 1 file']);
  assert.deepEqual(await lists(), ['*Changes: src/Room.java', 'Lamps (Brighter lamps): src/Lamp.java']);
  // Ctrl+Space makes a list the active one; it goes first, and the next change belongs to it.
  await row('Lamps').click(); await page.keyboard.press('Control+Space');
  await until(['[ ]*Lamps 1 file', '[ ]Changes 1 file', '[ ]Room.java src', '[ ]Unversioned Files 1 file']);
  write('web/index.html', '<p>lamp</p>\n'); await page.click('.rb-gitc-tools [aria-label="Refresh"]');
  await until(['[ ]*Lamps 2 files', '[ ]Changes 1 file', '[ ]Room.java src', '[ ]Unversioned Files 1 file']);
  // F2 edits the list; the active one cannot stop being it. Its comment is the message.
  await row('Lamps').click(); await page.keyboard.press('F2');
  assert.deepEqual(await dialog(), { title: 'Edit Changelist', name: 'Lamps', comment: 'Brighter lamps', active: [true, true], ok: true, badge: false, help: false });
  await page.fill('.rb-gitd input.rb-dialog-input', 'All lamps'); await page.fill('.rb-gitd textarea', 'Every lamp'); await ok();
  await until(['[ ]*All lamps 2 files', '[ ]Changes 1 file', '[ ]Room.java src', '[ ]Unversioned Files 1 file']);
  assert.equal(await message(), 'Every lamp');
  // Delete Changelist: the active one asks where its changes go, another one whether they may go to the active one.
  await choose('All lamps', 'Delete Changelist');
  assert.deepEqual([(await dialog()).title, await page.$$eval('.rb-gitd select option', list => list.map(item => item.textContent))], ['Delete Active Changelist', ['Changes']]);
  await ok();
  await until(['[ ]*Changes 3 files', '[ ]index.html web', '[ ]Lamp.java src', '[ ]Room.java src', '[ ]Unversioned Files 1 file']);
  await row('index.html').click(); await page.keyboard.press('Alt+Shift+KeyM'); await page.fill('.rb-gitd input.rb-dialog-input', 'Pages'); await ok();
  await until(['[ ]*Changes 2 files', '[ ]Lamp.java src', '[ ]Room.java src', '[ ]Pages 1 file', '[ ]Unversioned Files 1 file']);
  await choose('Pages', 'Delete Changelist');
  assert.deepEqual([(await dialog()).title, await page.$eval('.rb-gitd .rb-gitd-text', node => node.textContent), await page.$$eval('.rb-gitd .rb-dialog-actions button', list => list.map(item => item.textContent))],
    ['Delete Changelist', "Delete the changelist 'Pages'?\nThe active changelist takes its 1 change.", ['Yes', 'No']]);
  await ok(); await until(['[ ]*Changes 3 files', '[ ]index.html web', '[ ]Lamp.java src', '[ ]Room.java src', '[ ]Unversioned Files 1 file']);
  // An unversioned file is added and goes to the list.
  await row('Unversioned Files').click(); await page.keyboard.press('ArrowRight'); await row('Loose.txt').click(); await page.keyboard.press('Alt+Shift+KeyM');
  assert.equal((await dialog()).name, 'Changes'); await page.fill('.rb-gitd input.rb-dialog-input', 'Loose ends'); await page.click('.rb-gitd input[type=checkbox]'); await ok();
  await until(['[ ]*Loose ends 1 file', '[ ]Loose.txt ' + path.basename(await page.evaluate(() => window.shown.repo().root)), '[ ]Changes 3 files', '[ ]index.html web', '[ ]Lamp.java src', '[ ]Room.java src']);
});

test('the menu of the rows follows what is chosen', options, async t => {
  const { page, row, menu, choose, dialog, ok, until, rows, calls } = await open(t);
  await row('Lamp.java').click({ button: 'right' });
  assert.deepEqual(await menu(), ['Commit File…', 'Rollback… Ctrl+Alt+Z', 'Move to Another Changelist… Alt+Shift+M', 'Show Diff Ctrl+D', 'Show Diff in a New Tab', 'Jump to Source F4', 'Copy Path/Reference…', 'Delete… Delete', '-Add to VCS Ctrl+Alt+A',
    'New Changelist…', 'Edit Changelist… F2', 'Create Patch from Local Changes…', 'Copy as Patch to Clipboard', 'Shelve Changes…', 'Refresh', 'Local History >', 'Git >']);
  await page.keyboard.press('Escape');
  await row('Changes').click({ button: 'right' });
  assert.deepEqual((await menu()).slice(0, 14), ['Commit Files…', 'Rollback… Ctrl+Alt+Z', 'Move Files to Another Changelist… Alt+Shift+M', 'Show Diff Ctrl+D', 'Show Diff in a New Tab', 'Jump to Source F4', 'Copy Path/Reference…', 'Delete… Delete', '-Add to VCS Ctrl+Alt+A',
    'New Changelist…', '-Delete Changelist', 'Edit Changelist… F2', 'Create Patch from Local Changes…', 'Copy as Patch to Clipboard']);
  await page.keyboard.press('Escape');
  await row('Unversioned Files').click({ button: 'right' });
  assert.deepEqual(await menu(), ['Commit File…', 'Rollback… Ctrl+Alt+Z', 'Move to Another Changelist… Alt+Shift+M', 'Show Diff Ctrl+D', 'Show Diff in a New Tab', 'Jump to Source F4', 'Copy Path/Reference…', 'Delete… Delete', 'Add to VCS Ctrl+Alt+A', 'Add to .gitignore >',
    '-Create Patch from Local Changes…', '-Copy as Patch to Clipboard', '-Shelve Changes…', 'Refresh', 'Local History >', 'Git >']);
  await page.keyboard.press('Escape');
  // An empty list that is not the active one, and a right click beside the rows, which is about the chosen one.
  await choose('Lamp.java', 'New Changelist…'); assert.equal((await dialog()).name, 'New changelist'); await ok();
  await until(['[ ]*Changes 2 files', '[ ]Lamp.java src', '[ ]Room.java src', 'New changelist', '[ ]Unversioned Files 1 file']);
  const empty = ['-Commit…', 'Rollback… Ctrl+Alt+Z', '-Show Diff Ctrl+D', '-Show Diff in a New Tab', '-Delete… Delete', 'New Changelist…', 'Delete Changelist', 'Set Active Changelist Ctrl+Space', 'Edit Changelist… F2',
    '-Create Patch from Local Changes…', '-Copy as Patch to Clipboard', '-Shelve Changes…', 'Refresh'];
  await row('New changelist').click({ button: 'right' }); assert.deepEqual(await menu(), empty); await page.keyboard.press('Escape');
  const tree = await page.$eval('.rb-gitc-tree > .rb-gitw-tree', node => { const { left, bottom } = node.getBoundingClientRect(); return { x: left + 60, y: bottom - 12 }; });
  await page.mouse.click(tree.x, tree.y, { button: 'right' }); assert.deepEqual(await menu(), empty); await page.keyboard.press('Escape');
  await choose('Lamp.java', 'New Changelist…'); assert.equal((await dialog()).name, 'New changelist-2'); await page.keyboard.press('Escape');
  // An empty list goes without a question.
  await choose('New changelist', 'Delete Changelist'); await until(['[ ]*Changes 2 files', '[ ]Lamp.java src', '[ ]Room.java src', '[ ]Unversioned Files 1 file']);
  // Commit File… checks that file only and waits for the message.
  await choose('Room.java', 'Commit File…');
  assert.deepEqual([await rows(), await page.evaluate(() => document.activeElement.getAttribute('aria-label')), await page.$eval('.rb-gitc-count', node => node.textContent)],
    [['[ ]*Changes 2 files', '[ ]Lamp.java src', '[x]Room.java src', '[ ]Unversioned Files 1 file'], 'Commit Message', '1 modified']);
  // Rows that other parts of the workbench run get the file.
  await choose('Room.java', 'Delete…'); await row('Room.java').click(); await page.keyboard.press('F4');
  for (let wait = 0; wait < 50 && !calls.some(call => call[0] === 'vscode.open'); wait++) await page.waitForTimeout(100);
  const [, one, all] = calls.find(call => call[0] === 'rocketbrain.project.delete');
  assert.deepEqual([one.contextValue, path.basename(one.resourceUri.fsPath), all.length, path.basename(calls.find(call => call[0] === 'vscode.open')[1].fsPath)], ['rocketbrain.project.file', 'Room.java', 1, 'Room.java']);
});

test('DataGrip has its own rows in the menu, and Rollback… waits for a change', options, async t => {
  const { page, row, menu, choose, until, git } = await open(t, { mode: 'database' });
  await row('Lamp.java').click({ button: 'right' });
  assert.deepEqual((await menu()).slice(3, 7), ['Show Diff Ctrl+D', 'Show Diff in a New Tab', '-Show Local Changes as UML Ctrl+Alt+Shift+D', 'Jump to Source F4']);
  await page.keyboard.press('Escape');
  await choose('Changes', 'Refresh'); git('checkout', '-q', '--', '.'); await page.click('.rb-gitc-tools [aria-label="Refresh"]');
  await until(['*Changes', '[ ]Unversioned Files 1 file']);
  await row('Changes').click({ button: 'right' }); assert.deepEqual((await menu()).slice(0, 2), ['-Commit…', '-Rollback… Ctrl+Alt+Z']);
});

test('Commit… takes the active changelist, and its comment is the message', options, async t => {
  const { page, row, ok, until, rows, lists, message, git } = await open(t);
  await row('Room.java').click(); await page.keyboard.press('Alt+Shift+KeyM'); await page.fill('.rb-gitd input.rb-dialog-input', 'Rooms'); await page.fill('.rb-gitd textarea', 'More seats'); await ok();
  await until(['[ ]*Changes 1 file', '[ ]Lamp.java src', '[ ]Rooms 1 file', '[ ]Unversioned Files 1 file']);
  // What is typed is kept as the comment of the active list, and stays when another one becomes active.
  await page.fill('.rb-gitc-message', 'Watts'); await row('Rooms').click();
  await row('Rooms').click(); await page.keyboard.press('Control+Space');
  await until(['[ ]*Rooms 1 file', '[ ]Changes 1 file', '[ ]Lamp.java src', '[ ]Unversioned Files 1 file']);
  assert.deepEqual([await message(), await lists()], ['Watts', ['*Rooms (More seats): src/Room.java', 'Changes (Watts): src/Lamp.java']]);
  // Alt+M: the message of the last commit, then the comment of the active list.
  await page.keyboard.press('Alt+KeyM');
  assert.deepEqual([await message(), await page.$eval('#rb-gitc-amend', node => node.checked), await page.evaluate(() => document.activeElement.getAttribute('aria-label'))], ['Start', true, 'Commit Message']);
  await page.keyboard.press('Alt+KeyM');
  assert.deepEqual([await message(), await page.$eval('#rb-gitc-amend', node => node.checked)], ['More seats', false]);
  await page.evaluate(() => window.committing.open({ all: true }));
  assert.deepEqual([await rows(), await page.$eval('.rb-gitc-page [aria-selected=true] .rb-gitw-text', node => node.textContent), await page.evaluate(() => document.activeElement.selectionEnd - document.activeElement.selectionStart)],
    [['[x]*Rooms 1 file', '[ ]Changes 1 file', '[ ]Lamp.java src', '[ ]Unversioned Files 1 file'], 'Rooms', 10]);
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  // The list stays without changes. The message is there for the next commit.
  await until(['*Rooms', '[ ]Changes 1 file', '[ ]Lamp.java src', '[ ]Unversioned Files 1 file']);
  assert.deepEqual([git('log', '-1', '--format=%s'), git('show', '--name-only', '--format=', 'HEAD'), await message(), await lists()], ['More seats', 'src/Room.java', 'More seats', ['*Rooms (More seats): ', 'Changes (Watts): src/Lamp.java']]);
  // The keys of the window.
  await page.click('.rb-gitc-message'); await page.keyboard.press('Control+KeyO'); assert.ok(await page.$('.rb-gitc-options')); await page.keyboard.press('Escape');
  await page.keyboard.press('Control+KeyM'); assert.ok(await page.$('.rb-gitc-history')); await page.keyboard.press('Escape');
});

test('Shelve Silently makes a shelf with the name of the list, and Unshelve Changes can choose another list', options, async t => {
  const { page, row, dialog, ok, until, lists, read } = await open(t);
  await row('Room.java').click(); await page.keyboard.press('Alt+Shift+KeyM'); await page.fill('.rb-gitd input.rb-dialog-input', 'Rooms'); await page.fill('.rb-gitd textarea', 'More seats'); await ok();
  await until(['[ ]*Changes 1 file', '[ ]Lamp.java src', '[ ]Rooms 1 file', '[ ]Unversioned Files 1 file']);
  assert.equal(await page.$eval('[aria-label="Shelve Silently"]', node => node.disabled), true);
  await row('Lamp.java').click(); assert.equal(await page.$eval('[aria-label="Shelve Silently"]', node => node.disabled), false);
  await page.keyboard.press('Control+Shift+KeyH');
  await until(['*Changes', '[ ]Rooms 1 file', '[ ]Unversioned Files 1 file']);
  assert.deepEqual([await read('src/Lamp.java'), await page.$$eval('.rb-gitw-tabs [role=tab]', list => list.map(node => node.textContent)), await page.$eval('.rb-gitc-page [aria-selected=true] .rb-gitw-text', node => node.textContent)],
    ['class Lamp {}\n', ['Commit', 'Shelf'], 'Rooms']);
  // Shelve Changes…: the list of the chosen rows, its changes and its comment.
  await row('Rooms').click({ button: 'right' }); await page.locator('.rb-tool-window-context-menu [role^=menuitem]', { hasText: 'Shelve Changes…' }).click();
  await page.waitForSelector('.rb-gitd-shelve');
  assert.deepEqual([await page.$eval('.rb-gitd-shelve-list', node => [node.selectedOptions[0].textContent, node.options.length, node.disabled]), await page.$eval('.rb-gitd-shelve-message', node => node.value), await page.$$eval('.rb-gitd-shelve .rb-gitw-text', list => list.at(-1).textContent)],
    [['Rooms', 2, false], 'More seats', 'Room.java']);
  await page.selectOption('.rb-gitd-shelve-list', { label: 'Changes' });
  assert.deepEqual([await page.$$eval('.rb-gitd-shelve .rb-gitw-text', list => list.length), await page.$eval('.rb-gitd-shelve-message', node => node.value)], [0, '']);
  await page.keyboard.press('Escape'); await page.waitForSelector('.rb-gitd', { state: 'detached' });
  // Unshelve Changes with another list, then the lists.
  await page.locator('.rb-gitw-tabs [role=tab]', { hasText: 'Shelf' }).click(); await page.click('.rb-gitc-shelf .rb-gitw-row[data-key^="shelf:"]'); await page.keyboard.press('Control+Shift+KeyU');
  await page.waitForSelector('.rb-gitd-unshelve'); assert.deepEqual([(await dialog()).name, (await dialog()).comment], ['Changes', 'Changes']);
  await page.fill('.rb-gitd input.rb-dialog-input', 'Rooms'); await ok();
  for (let wait = 0; wait < 50 && (await lists())[1] !== 'Rooms (More seats): src/Lamp.java src/Room.java'; wait++) await page.waitForTimeout(100);
  assert.deepEqual(await lists(), ['*Changes: ', 'Rooms (More seats): src/Lamp.java src/Room.java']);
});

test('Select Opened File in Changes View opens the rows above the file, and Rollback Changes shows the lists', options, async t => {
  const { page, row, ok, until, texts } = await open(t);
  await row('Room.java').click(); await page.keyboard.press('Alt+Shift+KeyM'); await page.fill('.rb-gitd input.rb-dialog-input', 'Rooms'); await ok();
  await until(['[ ]*Changes 1 file', '[ ]Lamp.java src', '[ ]Rooms 1 file', '[ ]Unversioned Files 1 file']);
  await page.evaluate(() => { window.opened = 'src/Room.java'; }); await page.click('[aria-label="Select Opened File in Changes View"]');
  await until(['[ ]*Changes 1 file', '[ ]Lamp.java src', '[ ]Rooms 1 file', '[ ]Room.java src', '[ ]Unversioned Files 1 file']);
  assert.equal(await page.$eval('.rb-gitc-page [aria-selected=true] .rb-gitw-text', node => node.textContent), 'Room.java');
  await page.evaluate(() => { window.opened = 'web/index.html'; }); await page.click('[aria-label="Select Opened File in Changes View"]');
  assert.equal(await page.$eval('.rb-gitc-page [aria-selected=true] .rb-gitw-text', node => node.textContent), 'Room.java', 'a file without changes leaves the choice as it is');
  await page.evaluate(() => void window.shown.actions.rollbackDialog()); await page.waitForSelector('.rb-gitd-rollback');
  const shown = await texts('.rb-gitd-rollback .rb-gitw-text');
  assert.deepEqual([shown.filter(text => ['Changes', 'Rooms'].includes(text)), shown.filter(text => /java$/.test(text)), await texts('.rb-gitd-rollback-count')], [['Changes', 'Rooms'], ['Lamp.java', 'Room.java'], ['2 modified']]);
  await page.keyboard.press('Escape');
});

test('Undo Commit… gives the changes of the commit to the chosen list, or to a new one', options, async t => {
  const { page, git, commit, entry, dialog, ok, lists, calls } = await open(t, { log: true });
  git('stash', '-q'); await commit('Add a page\n\nWith its text', { 'web/page.html': '<p>page</p>\n' }); git('stash', 'pop', '-q');
  await page.evaluate(() => window.shown.reload()); await page.waitForSelector('.rb-gitw-title:text-is("Add a page")');
  await page.locator('.rb-gitw-commit', { hasText: 'Add a page' }).first().click({ button: 'right' }); await entry('Undo Commit…').click(); await page.waitForSelector('.rb-gitd');
  assert.deepEqual(await dialog(), { title: 'Select Target Changelist', name: 'Changes', comment: 'Add a page', active: [false, false], ok: true, badge: false, help: true });
  await page.fill('.rb-gitd input.rb-dialog-input', 'Pages'); assert.equal((await dialog()).badge, true); await ok();
  for (let wait = 0; wait < 50 && !calls.some(call => call[0] === 'rocketbrain.vcs.commit.show'); wait++) await page.waitForTimeout(100);
  assert.deepEqual([await lists(), git('log', '-1', '--format=%s')], [['*Changes: src/Lamp.java src/Room.java', 'Pages (Add a page\n\nWith its text): web/page.html'], 'Start']);
});

test('files are dragged from one changelist to another, unversioned ones into Git too', options, async t => {
  const { page, until, row, choose, ok, lists, git } = await open(t);
  await choose('Lamp.java', 'New Changelist…'); await page.fill('.rb-gitd input.rb-dialog-input', 'Lamps'); await ok();
  await until(['[ ]*Changes 2 files', '[ ]Lamp.java src', '[ ]Room.java src', 'Lamps', '[ ]Unversioned Files 1 file']);
  // The rows are drawn anew when Git has answered, so that one can be away for a moment.
  const place = async name => { let box; while (!(box = await row(name).boundingBox())) await page.waitForTimeout(20); return [box.x + 60, box.y + box.height / 2]; };
  const over = async (from, to) => { await page.mouse.move(...await place(from)); await page.mouse.down(); await page.mouse.move(...(await place(from)).map((value, at) => value + (at ? 0 : 12))); await page.mouse.move(...await place(to), { steps: 4 }); };
  const seen = () => page.evaluate(() => [document.querySelector('.rb-gitw-dragged')?.textContent, document.querySelector('.rb-gitw-dragged')?.classList.contains('rb-gitw-dragged-no'), document.querySelector('.rb-gitw-drop .rb-gitw-text')?.textContent]);
  // Both files of the list, chosen before; over their own list there is nothing to drop on.
  await row('Lamp.java').click(); await row('Room.java').click({ modifiers: ['Control'] });
  await over('Lamp.java', 'Changes'); assert.deepEqual(await seen(), ['2 files', true, undefined]);
  await page.mouse.move(...await place('Lamps')); assert.deepEqual(await seen(), ['2 files', false, 'Lamps']);
  // Escape leaves them where they are.
  await page.keyboard.press('Escape'); await page.mouse.up(); assert.deepEqual(await seen(), [undefined, undefined, undefined]);
  assert.deepEqual(await lists(), ['*Changes: src/Lamp.java src/Room.java', 'Lamps: ']);
  await over('Lamp.java', 'Lamps'); await page.mouse.up();
  await until(['*Changes', '[ ]Lamps 2 files', '[ ]Unversioned Files 1 file']);
  // One of several chosen rows is chosen alone by a click, and dragged alone; a row of a list stands for its list.
  await row('Lamps').locator('.rb-gitw-twisty').click(); await row('Lamp.java').click(); await row('Room.java').click({ modifiers: ['Control'] }); await row('Room.java').click();
  assert.deepEqual(await page.$$eval('.rb-gitw-row[aria-selected=true] .rb-gitw-text', list => list.map(node => node.textContent)), ['Room.java']);
  await over('Room.java', 'Changes'); assert.deepEqual(await seen(), ['1 file', false, 'Changes']); await page.mouse.up();
  await until(['[ ]*Changes 1 file', '[ ]Room.java src', '[ ]Lamps 1 file', '[ ]Lamp.java src', '[ ]Unversioned Files 1 file']);
  await row('Unversioned Files').locator('.rb-gitw-twisty').click(); await over('Loose.txt', 'Lamp.java'); await page.mouse.up();
  await until(['[ ]*Changes 1 file', '[ ]Room.java src', '[ ]Lamps 2 files', '[ ]Lamp.java src', '[ ]Loose.txt work']);
  assert.deepEqual([await lists(), git('status', '--porcelain', 'Loose.txt').slice(0, 1)], [['*Changes: src/Room.java', 'Lamps: Loose.txt src/Lamp.java'], 'A']);
});
