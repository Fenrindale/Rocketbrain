'use strict';

// What Settings > Version Control > Git and > Confirmation change in the Git windows (docs/desktop-05810-git-settings.md), in a browser over real
// repositories (test/helpers/git-window-page.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { execFileSync } = require('node:child_process');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');
const { projectKey } = require('../src/vcs/git-program');

const runtime = browserRuntime();
async function open(t, options) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); } t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); const settings = options.settings ?? {}, opened = await openGitWindow(page, { ...options, settings });
  await page.waitForFunction(() => window.shown.repo());
  const until = (work, arg) => page.waitForFunction(work, arg, { timeout: 60000 }), dialog = title => page.waitForSelector(`[role$="dialog"][aria-label="${title}"]`, { timeout: 60000 }), press = text => page.click(`.rb-gitd .rb-dialog-button:text-is("${text}")`);
  const noted = title => until(title => window.notes.some(note => note.title.startsWith(title)), title).catch(async () => { throw Error(`${title}: ${JSON.stringify(await notes())} ${await page.evaluate(() => document.querySelector('.rb-gitd')?.textContent)}`); }), notes = () => page.evaluate(() => window.notes.map(({ kind, title, text, links }) => [kind, title, text, links])), clear = () => page.evaluate(() => { window.notes = []; });
  const follow = title => page.evaluate(title => window.noteLinks.find(item => item.title === title).run(), title);
  // The extension tells the window of a changed setting, as Code OSS tells the extension.
  const change = async values => { Object.assign(settings, values); for (const name of Object.keys(values)) opened.vscode.configurationChanged(name); await page.evaluate(() => window.shown.reload()); };
  return { ...opened, page, errors, settings, until, dialog, press, noted, notes, clear, follow, change };
}
const committing = page => page.evaluate(async () => { const body = document.querySelector('.pane-body'); for (const child of [...body.children]) child.remove(); window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.attach(body); await window.committing.reload(); });
/** A remote beside the project, and a clone of somebody else. */
function remote(item) {
  const bare = path.join(item.folder, 'remote.git'), other = path.join(item.folder, 'other'), git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(item.folder, 'init', '-q', '--bare', '-b', 'main', bare); item.git('remote', 'add', 'origin', bare); item.git('push', '-q', '-u', 'origin', 'main'); git(item.folder, 'clone', '-q', '-c', 'core.autocrlf=false', bare, other);
  for (const [key, value] of [['user.name', 'Other'], ['user.email', 'other@example.invalid'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) git(other, 'config', key, value);
  return { bare, theirs(message, name) { git(other, 'pull', '-q', '--ff-only'); fs.writeFileSync(path.join(other, name), `${message}\n`); git(other, 'add', '.'); git(other, 'commit', '-q', '-m', message); git(other, 'push', '-q'); return git(other, 'rev-parse', 'HEAD'); }, at: name => git(bare, 'rev-parse', name) };
}

test('a commit waits for the answer about CRLF, then with what was found below its message', { skip: runtime.skip, timeout: 240000 }, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': 'a\n', 'b.txt': 'b\n' }); fs.writeFileSync(path.join(item.root, 'a.txt'), 'a\r\nb\r\n'); fs.writeFileSync(path.join(item.root, 'b.txt'), 'c\n'); item.git('checkout', '-q', '--detach');
  const { page, errors, settings, dialog, press, noted, notes, clear, until } = await open(t, { root: item.root }); await committing(page);
  const tick = name => page.locator(`.rb-gitc-page .rb-gitw-row[data-key="file:${name}"] input[type=checkbox]`).click(), head = () => item.git('log', '-1', '--format=%s'), buttons = () => page.$$eval('.rb-gitc-page .rb-gitc-buttons .rb-dialog-button', list => list.map(node => node.textContent));
  const said = () => page.$eval('.rb-gitc-error', node => [node.hidden ? '' : node.textContent, node.classList.contains('rb-gitc-warning')]), commit = () => page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  await tick('a.txt'); await page.fill('.rb-gitc-message', 'Windows lines'); await commit(); await dialog('Line Separators Warning');
  assert.match(await page.$eval('.rb-gitd', node => node.textContent), /A text file of this commit has CRLF line separators, and Git would keep them in the repository: a\.txt\./); assert.deepEqual(await page.$$eval('.rb-gitd .rb-dialog-button', list => list.map(node => node.textContent)), ['Fix and Commit', 'Commit As Is', 'Cancel']);
  await press('Cancel'); await page.waitForSelector('.rb-gitd', { state: 'detached' }); assert.equal(head(), 'Start'); assert.deepEqual(await buttons(), ['Commit', 'Commit and Push…']);
  // Committed as it is: the commit without a branch still waits, below the message and in a notification.
  await commit(); await dialog('Line Separators Warning'); await page.click('.rb-gitd input[type=checkbox]'); await press('Commit As Is'); await noted('Commit checks failed'); assert.equal(settings['rocketbrain.git.warnCrlf'], false); assert.equal(head(), 'Start');
  assert.match((await said())[0], /^HEAD is detached in /); assert.equal((await said())[1], true); assert.deepEqual(await buttons(), ['Commit Anyway', 'Commit Anyway and Push…']); assert.deepEqual((await notes())[0].slice(0, 2), ['warning', 'Commit checks failed']);
  // Another file, another commit: it is looked at again.
  await tick('b.txt'); assert.deepEqual(await said(), ['', false]); assert.deepEqual(await buttons(), ['Commit', 'Commit and Push…']); await tick('b.txt'); await clear();
  await commit(); await noted('Commit checks failed'); await page.fill('.rb-gitc-message', 'Lines of Windows'); assert.deepEqual(await buttons(), ['Commit', 'Commit and Push…']); await commit(); await until(() => document.querySelector('.rb-gitc-page .rb-dialog-primary').textContent === 'Commit Anyway'); await commit(); await noted('1 file committed');
  assert.equal(head(), 'Lines of Windows'); assert.deepEqual(await buttons(), ['Commit', 'Commit and Push…']); assert.deepEqual(await said(), ['', false]);
  // The message stays for the next commit, and is chosen as a whole when the window is opened for it.
  assert.equal(await page.$eval('.rb-gitc-message', node => node.value), 'Lines of Windows'); await page.evaluate(() => window.committing.open({ all: true })); assert.deepEqual(await page.$eval('.rb-gitc-message', node => [node.selectionStart, node.selectionEnd]), [0, 16]);
  settings.clearMessage = true; settings['rocketbrain.git.warnDetachedHead'] = false; await page.evaluate(() => window.committing.reload()); await page.fill('.rb-gitc-message', 'B'); await clear(); await commit(); await noted('1 file committed'); assert.equal(await page.evaluate(() => window.notes.at(-1).text), 'B'); assert.equal(await page.$eval('.rb-gitc-message', node => node.value), ''); assert.deepEqual(errors, []);
});

test('a refused push asks how the commits of the remote come in, and may do it by itself the next time', { skip: runtime.skip, timeout: 300000 }, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': 'a\n' }); const far = remote(item);
  const { page, errors, settings, dialog, press, noted, notes, clear, follow, until, calls } = await open(t, { root: item.root });
  const push = async () => { await page.evaluate(() => { void window.shown.actions.push(); }); await dialog(`Push Commits to ${path.basename(item.root)}`); await press('Push'); };
  const first = far.theirs('Theirs', 'theirs.txt'); await item.commit('Mine', { 'mine.txt': 'mine\n' }); await push(); await dialog('Push Rejected'); await press('Cancel'); await noted('Push rejected'); assert.deepEqual((await notes()).map(note => note[0]), ['warning']); assert.equal(far.at('main'), first); await clear();
  await push(); await dialog('Push Rejected'); await page.click('.rb-gitd input[type=checkbox]'); await press('Rebase'); await noted('Pushed 1 commit to origin/main'); assert.deepEqual((await notes()).at(-1), ['info', 'Pushed 1 commit to origin/main', '1 commit came in from origin/main before.', ['View Received Commit']]);
  assert.equal(settings['rocketbrain.git.updateRejectedPush'], true); assert.equal(settings['rocketbrain.git.updateMethod'], 'rebase'); assert.equal(far.at('main'), item.git('rev-parse', 'HEAD')); assert.equal(item.git('log', '--format=%s'), 'Mine\nTheirs\nStart');
  // The commits that came in stand in a tab of their own.
  await follow('View Received Commit'); await until(() => /^Update Info: /.test(document.querySelector('.rb-gitw-tabs [aria-selected="true"]')?.textContent ?? '')); await until(() => document.querySelectorAll('.rb-gitw-table .rb-gitw-commit').length === 1); assert.ok(calls.some(([name]) => name === 'reveal')); await clear();
  // Without a question, by the method that was kept.
  far.theirs('Theirs again', 'more.txt'); await item.commit('Mine again', { 'mine.txt': 'again\n' }); await push(); await noted('Pushed 1 commit to origin/main'); assert.equal(item.git('log', '--merges', '--format=%s'), ''); assert.equal(far.at('main'), item.git('rev-parse', 'HEAD')); assert.deepEqual(errors, []);
});

test('protected branches take no forced push and no Delete, and Commit and Push can go without its window', { skip: runtime.skip, timeout: 300000 }, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': 'a\n' }); const far = remote(item); item.git('branch', 'topic'); item.git('push', '-q', 'origin', 'topic'); item.git('branch', '--set-upstream-to=origin/topic', 'topic');
  const { page, errors, dialog, press, noted, change, clear } = await open(t, { root: item.root });
  const forced = async branch => { await page.evaluate(branch => { void window.shown.actions.push(branch); }, branch); await dialog(`Push Commits to ${path.basename(item.root)}`); await page.click('.rb-gitd-split'); const row = page.locator('.rb-tool-window-context-menu [role^=menuitem]').filter({ hasText: 'Force Push' }); await row.waitFor(); const isOff = await row.getAttribute('aria-disabled') === 'true' || await row.isDisabled(); await page.keyboard.press('Escape'); if (await page.$('.rb-gitd-push')) await press('Cancel'); await page.waitForSelector('.rb-gitd-push', { state: 'detached' }); return !isOff; };
  const deletable = name => page.evaluate(name => !!window.shown.actions.refMenu({ kind: 'remote', name }).at(-1).run, name);
  await item.commit('One', { 'a.txt': 'b\n' }); item.git('branch', '-f', 'topic', 'HEAD'); await page.evaluate(() => window.shown.reload());
  assert.deepEqual([await forced('main'), await forced('topic'), await deletable('origin/main'), await deletable('origin/topic')], [false, true, false, true]);
  await change({ 'rocketbrain.git.protectedBranches': ['top.*'] }); assert.deepEqual([await forced('main'), await forced('topic'), await deletable('origin/main'), await deletable('origin/topic')], [true, false, true, false]);
  // Commit and Push…: the window, no window, and the window for protected branches only.
  await committing(page); const send = async name => { fs.writeFileSync(path.join(item.root, 'a.txt'), `${name}\n`); await page.evaluate(() => window.committing.reload()); await page.evaluate(() => window.committing.open({ all: true })); await page.fill('.rb-gitc-message', name); await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-button:not(.rb-dialog-primary)'); };
  await send('With the window'); await dialog(`Push Commits to ${path.basename(item.root)}`); await press('Cancel'); await page.waitForSelector('.rb-gitd-push', { state: 'detached' });
  await change({ 'rocketbrain.git.showPushDialog': false }); await clear(); await send('Without it'); await noted('Pushed 3 commits to origin/main'); assert.equal(far.at('main'), item.git('rev-parse', 'HEAD'));
  await change({ 'rocketbrain.git.showPushDialog': true, 'rocketbrain.git.showPushDialogForProtected': true }); await clear(); await send('Not protected'); await noted('Pushed 1 commit to origin/main');
  await change({ 'rocketbrain.git.protectedBranches': ['main'] }); await send('Protected'); await dialog(`Push Commits to ${path.basename(item.root)}`); await press('Cancel'); assert.deepEqual(errors, []);
});

test('Advanced Settings: Force Push asks until it is told not to, received commits show by themselves, and a new branch gets a clean name', { skip: runtime.skip, timeout: 300000 }, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': 'a\n' }); const far = remote(item); item.git('push', '-q', 'origin', 'main:topic'); item.git('branch', 'topic'); item.git('branch', '--set-upstream-to=origin/topic', 'topic'); const start = far.at('topic');
  const { page, errors, settings, dialog, press, noted, clear, change, until, calls } = await open(t, { root: item.root }), gone = () => page.waitForSelector('.rb-gitd', { state: 'detached' });
  const force = async () => { await page.evaluate(() => { void window.shown.actions.push('topic'); }); await dialog(`Push Commits to ${path.basename(item.root)}`); await page.click('.rb-gitd-split'); await page.locator('.rb-tool-window-context-menu [role^=menuitem]').filter({ hasText: 'Force Push' }).click(); }, moved = async name => { await item.commit(name, { 'a.txt': `${name}\n` }); item.git('branch', '-f', 'topic', 'HEAD'); await page.evaluate(() => window.shown.reload()); };
  await moved('One'); await force(); await dialog('Force Push'); assert.match(await page.textContent('.rb-gitd'), /origin\/topic will have the commits of topic only\. Commits of others that were fetched before are lost there\./u); await press('Cancel'); await gone(); assert.equal(far.at('topic'), start);
  await change({ 'rocketbrain.git.safeForcePush': false }); await force(); await dialog('Force Push'); assert.match(await page.textContent('.rb-gitd'), /also those that were never fetched/u); await page.click('.rb-gitd input[type=checkbox]'); await press('Force Push'); await noted('Pushed 1 commit to origin/topic'); assert.equal(far.at('topic'), item.git('rev-parse', 'HEAD')); assert.equal(settings['rocketbrain.git.warnForcePush'], false);
  await moved('Two'); await clear(); await force(); await noted('Pushed 1 commit to origin/topic'); await gone(); assert.equal(far.at('topic'), item.git('rev-parse', 'HEAD'));
  // Update Project shows what came in, unless it is told not to.
  const update = async () => { await page.evaluate(() => { void window.shown.actions.updateProject(); }); await dialog('Update Project'); await press('OK'); await noted('1 file updated in 1 commit'); }, tab = () => page.evaluate(() => document.querySelector('.rb-gitw-tabs [aria-selected="true"]')?.textContent ?? '');
  item.git('push', '-q', 'origin', 'main'); await change({ 'rocketbrain.git.openUpdateInfo': false }); far.theirs('Theirs', 'theirs.txt'); const before = await tab(); await update(); await page.waitForTimeout(400); assert.equal(await tab(), before); assert.ok(!calls.some(([name]) => name === 'reveal'));
  await change({ 'rocketbrain.git.openUpdateInfo': true }); await clear(); far.theirs('Theirs again', 'more.txt'); await update(); await until(() => /^Update Info: /.test(document.querySelector('.rb-gitw-tabs [aria-selected="true"]')?.textContent ?? '')); await until(() => document.querySelectorAll('.rb-gitw-table .rb-gitw-commit').length === 1);
  // The name of a branch.
  const name = async (symbol, text) => { await change({ 'rocketbrain.git.branchNameSymbol': symbol }); await page.evaluate(() => { void window.shown.actions.newBranch(); }); await dialog('Create New Branch'); const field = page.locator('.rb-gitd input:not([type=checkbox])').first(); await field.fill(''); await field.pressSequentially(text); const value = await field.inputValue(); await press('Cancel'); await gone(); return value; };
  assert.deepEqual([await name('-', 'fix the login'), await name('_', 'fix: the login')], ['fix-the-login', 'fix_the_login']); assert.deepEqual(errors, []);
});

test('a new patch file is told of as Confirmation says, and a stashed file stands beside the one on the disk or the commit', { skip: runtime.skip, timeout: 300000 }, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': 'a\n', 'gone.txt': 'gone\n' }); fs.writeFileSync(path.join(item.root, 'a.txt'), 'b\n'); fs.rmSync(path.join(item.root, 'gone.txt')); fs.writeFileSync(path.join(item.root, 'new.txt'), 'new\n'); item.git('stash', 'push', '-q', '--include-untracked', '-m', 'Kept'); await item.commit('Two', { 'b.txt': 'b\n' });
  const { page, errors, settings, dialog, press, noted, notes, clear, calls, change, until } = await open(t, { root: item.root }), id = item.git('rev-parse', 'HEAD');
  const patch = async () => { await page.evaluate(id => { const row = window.shown.actions.commitMenu([{ id, parents: 1, subject: 'Two', author: 'Solo', refs: [], head: true, current: true, open: true }], {}).find(item => item.title === 'Create Patch…'); row.run(); }, id); await dialog('Patch File Settings'); await press('OK'); };
  const file = path.join(item.root, 'Two.patch'), shown = () => calls.filter(([name]) => name === 'revealFileInOS').length; await patch(); await dialog('Create Patch'); await press('Close'); await page.waitForSelector('.rb-gitd', { state: 'detached' }); assert.ok(fs.existsSync(file)); assert.equal(shown(), 0); const revealed = async count => { for (let turn = 0; turn < 100 && shown() < count; turn++) await page.waitForTimeout(100); assert.equal(shown(), count); }; assert.equal(settings['rocketbrain.vcs.confirm.patch'], undefined);
  await patch(); await dialog('Create Patch'); await page.click('.rb-gitd input[type=checkbox]'); await press('Show in Explorer'); await until(() => !document.querySelector('.rb-gitd')); await revealed(1); assert.equal(settings['rocketbrain.vcs.confirm.patch'], 'explorer');
  await page.evaluate(() => window.shown.reload()); await patch(); await page.waitForSelector('.rb-gitd', { state: 'detached' }); await revealed(2); await change({ 'rocketbrain.vcs.confirm.patch': 'nothing' }); await clear(); await patch(); await noted('Patch created'); assert.equal(shown(), 2); assert.deepEqual((await notes()).map(note => note.slice(0, 2)), [['info', 'Patch created']]);

  await committing(page); await page.evaluate(() => window.committing.open({ stash: true })); const stash = item.git('rev-parse', 'stash@{0}'); await until(() => [...document.querySelectorAll('.rb-gitc-stash-files .rb-gitw-row')].some(row => /a\.txt/.test(row.textContent)));
  const compare = async name => { calls.length = 0; await page.locator('.rb-gitc-stash-files .rb-gitw-row').filter({ hasText: name }).dblclick(); for (let turn = 0; turn < 50 && !calls.some(([command]) => command === 'vscode.diff'); turn++) await page.waitForTimeout(100); return calls.find(([command]) => command === 'vscode.diff').slice(1, 3).map(String); };
  const [left, right] = await compare('a.txt'); assert.ok(left.includes(stash), left); assert.match(right, /^file:.*a\.txt$/);
  const [none, now] = await compare('gone.txt'); assert.ok(!none.includes(stash), none); assert.match(now, /^file:.*gone\.txt$/);
  await change({ 'rocketbrain.git.stashDiff': 'parent' }); const [from, to] = await compare('a.txt'); assert.ok(from.includes(item.git('rev-parse', `${stash}^1`)) || from.includes(`${stash}^1`), from); assert.ok(to.includes(stash), to); assert.deepEqual(errors, []);
});

test('the answers that the Git window kept go into the settings once', { skip: runtime.skip, timeout: 240000 }, async t => {
  const item = await repository(t); await item.commit('Start', { 'a.txt': 'a\n' }); const far = remote(item); far.theirs('Theirs', 'theirs.txt');
  const { page, errors, settings, vscode, noted, notes, follow, until, dialog, press, change } = await open(t, { root: item.root, state: JSON.stringify({ update: { how: 'rebase', quiet: true }, dropQuietly: true }) });
  assert.deepEqual(settings, { 'rocketbrain.git.updateMethod': 'rebase', 'rocketbrain.vcs.confirm.update': false, 'rocketbrain.vcs.confirm.dropCommits': false });
  const kept = await page.evaluate(() => JSON.parse(window.stored)); assert.equal(kept.update, undefined); assert.equal(kept.dropQuietly, undefined);
  // Update Project does not ask then, and its commits have a tab.
  await page.evaluate(() => { void window.shown.actions.updateProject(); }); await noted('1 file updated in 1 commit'); assert.deepEqual((await notes()).at(-1)[3], ['View Commits']); await follow('View Commits'); await until(() => /^Update Info: /.test(document.querySelector('.rb-gitw-tabs [aria-selected="true"]')?.textContent ?? ''));
  await change({ 'rocketbrain.vcs.confirm.update': true }); await page.evaluate(() => { void window.shown.actions.updateProject(); }); await dialog('Update Project'); assert.deepEqual(await page.$$eval('.rb-gitd input[type=radio]', list => list.map(node => node.checked)), [false, true]);
  await page.click('.rb-gitd input[type=radio] >> nth=0'); await page.click('.rb-gitd input[type=checkbox]'); await press('OK'); await noted('All files are up-to-date'); assert.equal(settings['rocketbrain.git.updateMethod'], 'merge'); assert.equal(settings['rocketbrain.vcs.confirm.update'], false);
  // A changed setting counts at once, before the repository is read again.
  settings['rocketbrain.vcs.confirm.update'] = true; vscode.configurationChanged('rocketbrain.vcs.confirm'); await page.evaluate(() => { void window.shown.actions.updateProject(); }); await dialog('Update Project'); await press('Cancel'); await until(() => !document.querySelector('.rb-gitd'));
  settings['rocketbrain.vcs.confirm.update'] = false; vscode.configurationChanged('rocketbrain.vcs.confirm'); await page.evaluate(() => { window.notes = []; void window.shown.actions.updateProject(); }); await noted('All files are up-to-date'); assert.deepEqual(errors, []);
});

test('the History of a file shows as many commits as Confirmation says, and a chosen Git runs', { skip: runtime.skip, timeout: 240000 }, async t => {
  const item = await repository(t); for (let at = 1; at <= 5; at++) await item.commit(`Change ${at}`, { 'a.txt': `${at}\n` });
  const { page, errors, settings, change, vscode } = await open(t, { root: item.root, settings: { 'rocketbrain.vcs.history.rows': 2 } }), lines = () => page.$$eval('.rb-gitw-history .rb-gitw-commit', list => list.map(row => /Change \d/.exec(row.textContent)?.[0]));
  await page.evaluate(() => window.shown.showHistory({ file: 'a.txt', id: null })); await page.waitForFunction(() => document.querySelectorAll('.rb-gitw-history .rb-gitw-commit').length === 2); assert.deepEqual(await lines(), ['Change 5', 'Change 4']);
  await change({ 'rocketbrain.vcs.history.limit': false }); await page.waitForFunction(() => document.querySelectorAll('.rb-gitw-history .rb-gitw-commit').length === 5);
  // A program that is no Git: the window says what it tried.
  const program = path.join(item.folder, 'no-git.exe'); fs.writeFileSync(program, 'nothing'); assert.ok(projectKey(item.root)); const run = async file => { settings.executablePath = file; vscode.configurationChanged('rocketbrain.git.executablePath'); await page.evaluate(() => window.shown.reload()); }; await run(program);
  await page.waitForFunction(() => /Git could not be started as .*no-git\.exe/.test(document.querySelector('.rb-gitw')?.textContent ?? ''), null, { timeout: 60000 }); await run(''); await page.waitForFunction(() => document.querySelectorAll('.rb-gitw-history .rb-gitw-commit').length === 5, null, { timeout: 60000 }); assert.deepEqual(errors, []);
});
