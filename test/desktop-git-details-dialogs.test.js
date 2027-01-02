'use strict';

// The windows of Git and the Commit window as 0.599.0 left them (docs/desktop-05990-git-details.md): chosen changes of a commit, Rebase… with
// --interactive, Validate of Reset Head, Apply Patch with other folders and with conflicts, Group By, ignored files, a merge commit without all of its
// changes, Commit and Rebase…, the lock of a worktree and the size of the Branches popup.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');

const runtime = browserRuntime(), wait = { skip: runtime.skip, timeout: 300000 };

// commit: with the Commit tool window in place of the Git window.
async function open(t, item, { commit = false, ...options } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); }
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(60000);
  const opened = await openGitWindow(page, { root: item.root, ...options }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  if (commit) await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  const until = (run, argument) => page.waitForFunction(run, argument, { timeout: 60000 });
  const texts = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(node => node.textContent.trim()), selector);
  const menu = () => page.$$eval('.rb-tool-window-context-menu [role^=menuitem]', list => list.filter(node => node.getClientRects().length).map(node => { const copy = node.cloneNode(true); for (const key of copy.querySelectorAll('kbd, .rb-tool-window-context-key, .rb-tool-window-context-shortcut')) key.remove(); return `${node.disabled ? '-' : ''}${copy.textContent.trim()}`; }));
  const entry = title => page.locator('.rb-tool-window-context-menu [role^=menuitem]', { hasText: title }).last();
  const dialog = title => page.getByRole('dialog', { name: title, exact: true }).or(page.getByRole('alertdialog', { name: title, exact: true }));
  const press = (title, name) => dialog(title).getByRole('button', { name, exact: true }).click(), gone = title => dialog(title).waitFor({ state: 'detached' });
  const noted = title => until(title => window.notes.some(note => note.title === title), title), last = () => page.evaluate(() => window.notes.at(-1));
  const row = text => page.locator('.rb-gitw-commit', { has: page.locator(`.rb-gitw-title:text-is("${text}")`) }).first();
  return { ...opened, page, until, texts, menu, entry, dialog, press, gone, noted, last, row };
}
const subjects = item => item.git('log', '--format=%s', '--reverse').split('\n');
const write = (item, name, text) => { const file = path.join(item.root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const settle = async check => { for (let turn = 0; turn < 150 && !check(); turn++) await new Promise(done => setTimeout(done, 100)); assert.ok(check()); };

test('chosen changes of a commit become a commit of their own or leave it, and Undo puts the branch back', wait, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': '1\n' }); await item.commit('Two things', { 'a.txt': '2\n', 'b.txt': '2\n' }); await item.commit('Later', { 'c.txt': '3\n' });
  const { page, until, entry, press, noted, last, row, menu, dialog } = await open(t, item), first = item.git('rev-parse', 'HEAD');
  const file = name => page.locator('.rb-gitw-files .rb-gitw-row', { hasText: name }).first();
  await row('Two things').click(); await file('b.txt').click({ button: 'right' });
  assert.deepEqual((await menu()).slice(5, 11), ['Revert Selected Changes', 'Cherry-Pick Selected Changes', 'Extract Selected Changes to Separate Commit…', 'Drop Selected Changes', 'Create Patch…', 'Get from Revision']);
  await entry('Extract Selected Changes to Separate Commit…').click();
  const text = dialog('New Commit Message').locator('textarea'); assert.equal(await text.inputValue(), 'Two things'); await text.fill('Only b'); await press('New Commit Message', 'OK');
  await noted('1 file extracted to a commit of its own'); assert.deepEqual([subjects(item), (await last()).text, (await last()).links], [['Start', 'Two things', 'Only b', 'Later'], 'Only b', ['Undo']]);
  await page.evaluate(() => window.noteLinks[0].run()); await settle(() => item.git('rev-parse', 'HEAD') === first);
  // Drop asks nothing; the commits after it follow.
  await until(() => document.querySelectorAll('.rb-gitw-commit').length === 3); await row('Two things').click(); await file('b.txt').click({ button: 'right' }); await entry('Drop Selected Changes').click();
  await until(() => window.notes.some(note => /^Dropped the changes of 1 file from /u.test(note.title)));
  assert.deepEqual([subjects(item), item.git('show', '--format=', '--name-only', 'HEAD~1'), fs.existsSync(path.join(item.root, 'b.txt'))], [['Start', 'Two things', 'Later'], 'a.txt', false]);
});

test('--interactive of Rebase… goes on with Rebasing Commits, where --autosquash has put fixups below their commits', wait, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': '1\n' }); item.git('checkout', '-q', '-b', 'topic');
  await item.commit('One', { 'one.txt': '1\n' }); await item.commit('Two', { 'two.txt': '2\n' }); await item.commit('fixup! One', { 'one.txt': '1b\n' });
  item.git('checkout', '-q', 'main'); const base = await item.commit('Main', { 'm.txt': 'm\n' }); item.git('checkout', '-q', 'topic');
  const { page, texts, dialog, press, noted } = await open(t, item);
  await page.evaluate('void window.shown.actions.rebaseDialog()'); await page.waitForSelector('.rb-gitd-run');
  const option = id => page.locator(`.rb-gitd-popup-row[data-flag="${id}"]`); await page.click('.rb-gitd-run-options');
  assert.equal(await option('--interactive').isDisabled(), false); await option('--interactive').click(); await option('--autosquash').click(); await page.keyboard.press('Escape');
  await page.locator('.rb-gitd-run input[placeholder="branch or hash"]').first().fill('main'); await press('Rebase', 'Rebase');
  await dialog('Rebasing Commits').waitFor(); assert.deepEqual(await texts('.rb-gitd-rebase-row'), ['One', 'fixup! Onefixup', 'Two']);
  await press('Rebasing Commits', 'Start Rebasing'); await noted('Rebased topic on main');
  assert.deepEqual([subjects(item), item.git('merge-base', 'main', 'topic'), item.git('show', 'HEAD~1:one.txt')], [['Start', 'Main', 'One', 'Two'], base, '1b']);
});

test('Validate of Reset Head shows the files of the commit that is named, or what is wrong with the name', wait, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': '1\n' }); const id = await item.commit('Later\n\nWith a body', { 'src/b.txt': '2\n' });
  const { page, texts, dialog, press, gone, until } = await open(t, item);
  await page.evaluate('void window.shown.actions.resetHead()'); await dialog('Reset Head').waitFor(); await press('Reset Head', 'Validate');
  const paths = `Paths affected in commit ${id.slice(0, 8)}`; await dialog(paths).waitFor();
  assert.deepEqual([await texts('.rb-gitd-paths-of .rb-gitw-text'), await page.$eval('.rb-gitd-paths-message', node => node.value)], [['work', 'src', 'b.txt'], 'Later\n\nWith a body']);
  await press(paths, 'OK'); await gone(paths); await dialog('Reset Head').getByLabel('To Commit').fill('nowhere'); await press('Reset Head', 'Validate');
  await until(() => document.querySelector('.rb-gitd-error')?.textContent); assert.match((await texts('.rb-gitd-error'))[0], /nowhere|revision/u); await press('Reset Head', 'Cancel');
  assert.equal(item.git('rev-parse', 'HEAD'), id);
});

const foreign = ['diff --git a/other/a.txt b/other/a.txt', '--- a/other/a.txt', '+++ b/other/a.txt', '@@ -1,3 +1,3 @@', ' one', '-two', '+TWO', ' three', ''].join('\n');
test('Change Directory Paths of Apply Patch brings the files of a patch to the folders they have here', wait, async t => {
  const item = await repository(t), file = path.join(item.folder, 'x.patch'); await item.commit('Start', { 'app/deep/a.txt': 'one\ntwo\nthree\n' }); fs.writeFileSync(file, foreign);
  const { page, texts, entry, menu, press, until } = await open(t, item, { commit: true });
  void page.evaluate(file => { void window.committing.applyPatch(file); }, file); await page.waitForSelector('.rb-gitd-apply .rb-gitw-row');
  const tree = '.rb-gitd-apply .rb-gitw-tree', ready = () => page.$eval('.rb-gitd .rb-dialog-primary', node => !node.disabled), paths = () => page.click('.rb-gitd-apply [aria-label="Change Directory Paths"]');
  // There is no other/a.txt here: its box is empty, with a link to the folder that the names count from.
  await until(tree => /Choose base path…/u.test(document.querySelector(tree).textContent), tree); assert.equal(await ready(), false);
  await page.locator(`${tree} .rb-gitw-text`, { hasText: 'a.txt' }).first().click(); await paths();
  assert.deepEqual(await menu(), ['Map Base Directory…', 'Remove Leading Directory', 'Remove All Leading Directories', '-Restore Leading Directory', '-Restore All Leading Directories']);
  await entry('Remove Leading Directory').click(); await until(tree => /stripped 1/u.test(document.querySelector(tree).textContent), tree);
  await page.evaluate(root => { window.host.pickFolder = async () => `${root}\\app\\deep`; }, item.root); await paths(); await entry('Map Base Directory…').click();
  await until(() => !document.querySelector('.rb-gitd .rb-dialog-primary').disabled); assert.deepEqual(await texts(`${tree} .rb-gitw-text`), ['work', 'app\\deep', 'a.txt']);
  await press('Apply Patch', 'OK'); await settle(() => fs.readFileSync(path.join(item.root, 'app/deep/a.txt'), 'utf8').replace(/\r\n/gu, '\n') === 'one\nTWO\nthree\n');
});

test('a patch that does not fit opens a merge window for its file, and Abort and Rollback takes the whole patch back', wait, async t => {
  const item = await repository(t), file = path.join(item.folder, 'x.patch'); await item.commit('Start', { 'other/a.txt': 'one\ntwo\nthree\n' });
  // Only a patch that names what it was made from can be merged.
  write(item, 'other/a.txt', 'one\ntheirs\nthree\n'); write(item, 'n.txt', 'new\n'); item.git('add', 'n.txt'); item.git('diff', 'HEAD', `--output=${file}`); item.git('reset', '-q', '--hard');
  write(item, 'other/a.txt', 'one\nours\nthree\n'); const { page, until, dialog, press, noted } = await open(t, item, { commit: true }), read = name => fs.readFileSync(path.join(item.root, name), 'utf8').replace(/\r\n/gu, '\n');
  // No merge window on this page: it answers what the user pressed there.
  const begin = () => page.evaluate(file => { void window.committing.applyPatch(file); }, file); await begin(); await page.waitForSelector('.rb-gitd-apply .rb-gitw-row'); await until(() => !document.querySelector('.rb-gitd .rb-dialog-primary').disabled);
  assert.ok(await dialog('Apply Patch').isVisible()); await press('Apply Patch', 'OK'); await dialog('Abort Patch').waitFor();
  assert.equal(item.git('status', '--porcelain', 'n.txt'), 'A  n.txt'); assert.match(read('other/a.txt'), /^one\n<<<<<<< /u); assert.match(await dialog('Abort Patch').textContent(), /other\/a\.txt/u); await press('Abort Patch', 'Abort and Rollback'); await noted('The patch was taken back');
  assert.deepEqual([read('other/a.txt'), fs.existsSync(path.join(item.root, 'n.txt')), item.git('status', '--porcelain')], ['one\nours\nthree\n', false, 'M other/a.txt']);
  // Skip leaves that file as it was, and the others with the patch.
  await begin(); await page.waitForSelector('.rb-gitd-apply .rb-gitw-row'); await until(() => !document.querySelector('.rb-gitd .rb-dialog-primary').disabled); await press('Apply Patch', 'OK'); await dialog('Abort Patch').waitFor(); await press('Abort Patch', 'Skip'); await noted('1 file of the patch skipped');
  assert.deepEqual([read('other/a.txt'), read('n.txt')], ['one\nours\nthree\n', 'new\n']);
});

test('Group By of Rollback Changes and Shelve Changes turns the folders and the module off, and both keep it', wait, async t => {
  const item = await repository(t); await item.commit('Start', { 'src/a.txt': '1\n', 'web/b.txt': '1\n' }); write(item, 'src/a.txt', '2\n'); write(item, 'web/b.txt', '2\n');
  const { page, texts, menu, entry, press, until } = await open(t, item, { commit: true }), rows = () => texts('.rb-gitd .rb-gitw-row .rb-gitw-text');
  await until(() => document.querySelectorAll('.rb-gitc-page .rb-gitw-row').length === 3);
  await page.evaluate(() => { void window.shown.actions.rollbackDialog(); }); await page.waitForSelector('.rb-gitd .rb-gitw-row'); assert.deepEqual(await rows(), ['Changes', 'work', 'src', 'a.txt', 'web', 'b.txt']);
  await page.click('.rb-gitd [aria-label="Group By"]'); assert.deepEqual(await menu(), ['Directory', 'Module']); await entry('Directory').click(); assert.deepEqual(await rows(), ['Changes', 'work', 'a.txt', 'b.txt']); await page.keyboard.press('Escape');
  await page.locator('.rb-gitd .rb-gitw-text', { hasText: 'a.txt' }).first().click(); await page.keyboard.press('Control+Alt+KeyM'); assert.deepEqual(await rows(), ['Changes', 'a.txt', 'b.txt']); await press('Rollback Changes', 'Close');
  await page.evaluate(() => { void window.committing.shelve(); }); await page.waitForSelector('.rb-gitd-shelve .rb-gitw-row'); assert.deepEqual(await rows(), ['a.txt', 'b.txt']);
  await page.locator('.rb-gitd .rb-gitw-text', { hasText: 'a.txt' }).first().click(); await page.keyboard.press('Control+Alt+KeyP'); await page.keyboard.press('Control+Alt+KeyM'); assert.deepEqual(await rows(), ['work', 'src', 'a.txt', 'web', 'b.txt']); await press('Shelve Changes', 'Cancel');
});

test('an ignored file of the Commit window can be opened, added and deleted, and the only changelist stays', wait, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': '1\n', '.gitignore': '*.log\nbuild/\n' }); write(item, 'a.txt', '2\n'); write(item, 'trace.log', 'x\n'); write(item, 'build/A.class', 'x\n');
  const { page, menu, entry, until, calls } = await open(t, item, { commit: true }), row = name => page.locator(`.rb-gitc-page .rb-gitw-row[data-key="${name}"]`);
  await page.click('.rb-gitc-tools [aria-label="View Options"]'); await entry('Ignored Files').click(); await page.keyboard.press('Escape'); await row('ignored').locator('.rb-gitw-twisty').click(); await row('ignored:trace.log').waitFor();
  await row('ignored:trace.log').locator('.rb-gitw-text').click({ button: 'right' }); const rows = await menu(), has = title => rows.find(row => row.replace(/^-/u, '') === title);
  assert.deepEqual(['Jump to Source', 'Copy Path/Reference…', 'Delete…', 'Add to VCS'].map(has), ['Jump to Source', 'Copy Path/Reference…', 'Delete…', 'Add to VCS']); assert.equal(has('Add to .gitignore'), undefined);
  await page.keyboard.press('Escape'); await row('ignored:trace.log').locator('.rb-gitw-text').dblclick(); await settle(() => calls.some(call => /trace\.log/u.test(JSON.stringify(call))));
  await row('ignored:trace.log').locator('.rb-gitw-text').click({ button: 'right' }); await entry('Add to VCS').click(); await settle(() => item.git('status', '--porcelain', 'trace.log') === 'A  trace.log');
  // Delete Changelist of the only list can be chosen and does nothing.
  await until(() => document.querySelector('.rb-gitc-page .rb-gitw-row[data-key="file:trace.log"]')); await row('changes').locator('.rb-gitw-text').click({ button: 'right' }); assert.ok((await menu()).includes('Delete Changelist')); await entry('Delete Changelist').click();
  await page.waitForTimeout(300); assert.deepEqual([await page.locator('.rb-gitd').count(), await row('changes').count()], [0, 1]);
});

test('a merge commit that leaves changes out asks first', wait, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': '1\n', 'b.txt': '1\n' }); item.git('checkout', '-q', '-b', 'side'); await item.commit('Side', { 'a.txt': '2\n', 'b.txt': '2\n' }); item.git('checkout', '-q', 'main'); await item.commit('Main', { 'c.txt': '3\n' });
  item.git('merge', '--no-commit', '--no-ff', 'side'); const { page, texts, until, dialog, press, gone } = await open(t, item, { commit: true }), title = 'Changes Excluded from Merge Commit';
  await until(() => document.querySelectorAll('.rb-gitc-page .rb-gitw-row').length >= 3); const box = page.locator('.rb-gitc-page .rb-gitw-row[data-key="file:a.txt"] .rb-gitw-check'); if (!await box.isChecked()) await box.click();
  const other = page.locator('.rb-gitc-page .rb-gitw-row[data-key="file:b.txt"] .rb-gitw-check'); if (await other.isChecked()) await other.click(); await page.fill('.rb-gitc-message', 'Merge side');
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary'); await dialog(title).waitFor(); assert.deepEqual(await texts('.rb-gitd .rb-gitw-text'), ['work', 'b.txt']); await press(title, 'Cancel'); await gone(title); assert.equal(subjects(item).includes('Merge side'), false);
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary'); await dialog(title).waitFor(); await press(title, 'Commit Anyway'); await settle(() => subjects(item).includes('Merge side'));
});

test('Fixup… writes the message of the Commit window, whose arrow then has Commit and Rebase…', wait, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': '1\n' }); const one = await item.commit('One', { 'one.txt': '1\n' }); await item.commit('Two', { 'two.txt': '2\n' }); write(item, 'one.txt', '1b\n');
  const { page, until, menu, entry, dialog, texts, press, noted } = await open(t, item, { commit: true }); await until(() => document.querySelectorAll('.rb-gitc-page .rb-gitw-row').length === 2);
  assert.equal(await page.isVisible('.rb-gitc-others'), false); await page.evaluate(one => window.committing.open({ message: 'fixup! One', rebase: one, all: true }), one); await until(() => document.querySelector('.rb-gitc-message').value === 'fixup! One');
  const check = page.locator('.rb-gitc-page .rb-gitw-row[data-key="file:one.txt"] .rb-gitw-check'); if (!await check.isChecked()) await check.click();
  await page.click('.rb-gitc-others'); assert.deepEqual(await menu(), ['Commit and Push…', 'Commit and Rebase…']); await entry('Commit and Rebase…').click();
  await dialog('Rebasing Commits').waitFor(); assert.deepEqual(await texts('.rb-gitd-rebase-row'), ['One', 'Two', 'fixup! One']); assert.equal(await page.isVisible('.rb-gitc-others'), false);
  await press('Rebasing Commits', 'Start Rebasing'); await noted('Rebased 3 commits'); assert.deepEqual(subjects(item), ['Start', 'One', 'Two', 'fixup! One']);
});

test('a locked worktree has a lock behind its name, and the Branches popup keeps the size it was given', wait, async t => {
  const item = await repository(t), side = path.join(item.folder, 'work-side'); await item.commit('Start', { 'a.txt': '1\n' }); item.git('worktree', 'add', '-q', '-b', 'side', side); item.git('worktree', 'lock', side);
  const { page, until, entry } = await open(t, item); await page.evaluate('window.shown.worktrees()'); await until(() => document.querySelectorAll('.rb-gitw-worktree').length === 2);
  assert.deepEqual(await page.$$eval('.rb-gitw-worktree', list => list.map(node => node.querySelectorAll('.codicon-lock').length)), [0, 1]);
  const size = () => page.$eval('.rb-gitb', node => [node.offsetWidth, node.offsetHeight]), show = async () => { await page.evaluate('window.branchesPopup().then(() => 0)'); await page.waitForSelector('.rb-gitb'); }, close = async () => { await page.keyboard.press('Escape'); await page.waitForSelector('.rb-gitb', { state: 'detached' }); };
  await show(); const [width, height] = await size(), corner = await page.$eval('.rb-gitb-corner', node => { const box = node.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; });
  await page.mouse.move(...corner); await page.mouse.down(); await page.mouse.move(corner[0] + 60, corner[1] + 40, { steps: 3 }); await page.mouse.up(); assert.deepEqual(await size(), [width + 60, height + 40]);
  await close(); await show(); assert.deepEqual(await size(), [width + 60, height + 40]); await page.click('.rb-gitb [aria-label="Settings"]'); await entry('Restore Popup Size').click(); assert.deepEqual(await size(), [width, height]);
  await page.click('.rb-gitb [aria-label="Search for branches and actions"]'); await close(); await show(); assert.deepEqual(await size(), [width, height]);
});
