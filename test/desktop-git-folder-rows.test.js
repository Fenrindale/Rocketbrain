'use strict';

// The Git rows of a folder's menu in the Project view and the Files view (docs/desktop-03870-git-folder-rows.md): Add, Compare with
// Revision…, Compare with Branch or Tag…, Show History and Rollback… of the folder.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createActions } = require('../src/vcs/git-log-actions');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');

const runtime = browserRuntime();
const actions = createActions();
const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), read = name => fs.readFileSync(path.join(workbench, name), 'utf8');

test('the Git submenu of a folder runs Add, Compare with Revision…, Compare with Branch or Tag…, Show History and Rollback…', () => {
  const git = name => `"c":"rocketbrain.desktop.git","a":"${name}"`;
  const rows = `"a":"commitDirectory"},{"t":"Add","k":"Ctrl+Alt+A",${git('addFolder')},"e":"!rocketbrain.git.rowIgnored"},{"t":"Add to .gitignore","w":"rocketbrain.git.rowUntrackedBelow","s":[{"t":".gitignore",${git('ignoreFile')}},{"t":".git/info/exclude",${git('excludeFile')}}]},{"t":"Add to .gitignore","w":"!rocketbrain.git.rowUntrackedBelow","s":[],"u":1},"-",{"t":"Show Diff","k":"Ctrl+D"},`
    + `{"t":"Compare with Revision…",${git('compareFolderRevision')}},{"t":"Compare with Branch or Tag…",${git('compareFolderBranch')}},{"t":"Show History",${git('folderHistory')}},`
    + `{"t":"Show Current Revision"},{"t":"Rollback…","k":"Ctrl+Alt+Z",${git('rollbackFolder')}}`;
  // Once in the Project view of IntelliJ IDEA and once in the Files view of DataGrip. Show Diff and Show Current Revision were off
  // for a folder in IntelliJ IDEA 2026.3 and stay without a command.
  assert.equal(read('rocketbrainTitlebarMenu.ts').split(rows).length - 1, 2);
  const branches = read('rocketbrainGitBranches.ts');
  for (const name of ['addFolder', 'folderHistory', 'compareFolderRevision', 'compareFolderBranch', 'rollbackFolder']) assert.match(branches, new RegExp(`\\t\\t${name}: (?:async )?tab => \\{\\s+const folder = currentFolder\\(tab\\)`), name);
  assert.match(branches, /window\(\)\.openLog\(\{ branches: \['HEAD'\], \.\.\.folder \? \{ paths: \[folder\] \} : \{\} \}, `Log: on HEAD for \$\{folderName\(folder\)\}`\)/);
  assert.match(branches, /`Difference Between \$\{gitShortId\(id\)\} and Local Versions in \$\{folderName\(folder\)\}`/);
  assert.match(branches, /`Difference Between \$\{name\} and \$\{branch \? `\$\{branch\} \(Local\)` : 'Local'\} Versions in \$\{folderName\(folder\)\}`/);
});

test('Add of a folder puts only the files below it that Git does not know into the index', async t => {
  const repo = await repository(t);
  await repo.commit('Start', { 'src/a/One.java': 'class One {}\n', 'docs/read.txt': 'read\n' });
  fs.writeFileSync(path.join(repo.root, 'src', 'a', 'One.java'), 'class One { int x; }\n');
  fs.writeFileSync(path.join(repo.root, 'src', 'a', 'New.java'), 'class New {}\n');
  fs.writeFileSync(path.join(repo.root, 'docs', 'more.txt'), 'more\n');
  fs.writeFileSync(path.join(repo.root, '.gitignore'), 'skip.log\n'); fs.writeFileSync(path.join(repo.root, 'src', 'a', 'skip.log'), 'log\n');
  assert.deepEqual(await actions.add(repo.root, { under: 'src' }), { count: 1 });
  assert.equal(repo.git('status', '--porcelain', '--untracked-files=all'), 'A  src/a/New.java\n M src/a/One.java\n?? .gitignore\n?? docs/more.txt');
  // The root takes every file Git does not know; the ones it ignores stay out.
  assert.deepEqual(await actions.add(repo.root, { under: '' }), { count: 2 });
  assert.equal(repo.git('status', '--porcelain', '--', 'docs', '.gitignore', 'src/a/skip.log'), 'A  .gitignore\nA  docs/more.txt');
  await assert.rejects(actions.add(repo.root, { under: '../outside' }), /not inside the repository/);
});

test('a folder compares with a revision in the Changes tool window, shows its history in a Log tab and rolls back its changes', { skip: runtime.skip, timeout: 420000 }, async t => {
  const repo = await repository(t);
  await repo.commit('First', { 'src/a/One.java': 'class One {}\n', 'src/b/Two.java': 'class Two {}\n', 'notes.txt': 'notes\n' });
  await repo.commit('Second', { 'src/a/One.java': 'class One { int second; }\n' });
  await repo.commit('Third', { 'src/b/Two.java': 'class Two { int third; }\n' });
  const [third, second, first] = repo.git('log', '--format=%H').split('\n');
  fs.writeFileSync(path.join(repo.root, 'src', 'a', 'One.java'), 'class One { int local; }\n');
  fs.writeFileSync(path.join(repo.root, 'src', 'b', 'Two.java'), 'class Two { int local; }\n');
  fs.writeFileSync(path.join(repo.root, 'src', 'a', 'New.java'), 'class New {}\n');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); }
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: repo.root }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  // One look at the page: $$eval finds the nodes first and reads them in a second step, when the window may have drawn new ones.
  const texts = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(node => node.textContent.trim()), selector);
  const until = (run, argument) => page.waitForFunction(run, argument, { timeout: 60000 });

  // Show History: a Log tab of HEAD with the folder as its path, named as IntelliJ IDEA 2026.3 named it.
  await page.evaluate(() => window.shown.openLog({ branches: ['HEAD'], paths: ['src/a'] }, 'Log: on HEAD for a'));
  await until(() => document.querySelector('.rb-gitw-tabs [role=tab][aria-selected=true]')?.textContent === 'Log: on HEAD for a');
  await until(() => [...document.querySelectorAll('.rb-gitw-table .rb-gitw-title')].filter(node => node.getClientRects().length).map(node => node.textContent).join() === 'Second,First');

  // Compare with Revision…: File Revisions has the commits of the folder, the root has every commit.
  await page.evaluate(() => { window.chosen = []; window.revisions = folder => gitw.showGitFileRevisions(window.host, window.shown, folder, id => window.chosen.push(id)); });
  await page.evaluate("window.revisions('src/a')");
  await page.waitForSelector('.rb-gitb-revisions .rb-gitb-revision');
  assert.deepEqual(await page.$$eval('.rb-gitb-revisions .rb-gitb-revision', list => list.map(node => node.dataset.id)), [second, first]);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate('window.chosen'), [first]);
  await page.evaluate("window.revisions('')");
  await page.waitForSelector('.rb-gitb-revisions .rb-gitb-revision');
  assert.deepEqual(await page.$$eval('.rb-gitb-revisions .rb-gitb-revision', list => list.map(node => node.dataset.id)), [third, second, first]);
  await page.keyboard.press('Escape');

  // Compare with Branch or Tag… gives the branch to the folder's comparison.
  await page.evaluate(() => { window.branchChosen = []; return gitw.showGitCompareBranch(window.host, window.shown, 'src/a', name => window.branchChosen.push(name)); });
  await page.waitForSelector('.rb-gitb-compare .rb-gitw-row');
  await page.locator('.rb-gitb-compare .rb-gitw-search').fill('main'); await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate('window.branchChosen'), ['main']);

  // The Changes tool window: the files below the folder that differ from the revision, without the ones Git does not know.
  await page.evaluate(() => {
    const title = document.querySelector('.rb-tool-header-options'), body = document.querySelector('.pane-body');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.changes = gitw.createGitChangesWindow({ root: document.querySelector('.monaco-workbench'), make: kind => window.shown.details(kind), difference: (left, under) => window.shown.difference(left, under),
      history: () => undefined, show: () => window.outside('showChanges'), hide: () => void window.outside('hideChanges'), opened: open => void window.outside('opened', open) });
    window.changes.header(title, true); window.changes.attach(body);
  });
  const title = `Difference Between ${first.slice(0, 8)} and Local Versions in a`;
  await page.evaluate(request => window.changes.open(request), { kind: 'difference', left: first, under: 'src/a', title });
  assert.deepEqual(await texts('.rb-gitw-tabs [role=tab]'), [title]);
  assert.equal(await page.$eval('.rb-gitch .rb-gitw-blank', node => node.hidden ? '' : node.textContent), '');
  assert.deepEqual(await page.$$eval('.rb-gitch .rb-gitw-tools > button', list => list.map(node => [node.getAttribute('aria-label'), node.disabled])),
    [['Refresh', false], ['Show Diff', false], ['Get', true], ['Group By', false], ['Expand All', false], ['Collapse All', false]]);
  await until(() => document.querySelectorAll('.rb-gitch .rb-gitw-row[data-key$="file:src/a/One.java"]').length === 1);
  assert.deepEqual((await texts('.rb-gitch .rb-gitw-row .rb-gitw-text')).filter(text => text.endsWith('.java')), ['One.java']);
  await page.click('.rb-gitch .rb-gitw-row[data-key$="file:src/a/One.java"]');
  assert.equal(await page.$eval('.rb-gitch [aria-label="Get"]', node => node.disabled), false, 'Get takes the chosen files');
  await page.click('.rb-gitch [aria-label="Show Diff"]');
  for (let tries = 0; tries < 40 && !opened.calls.some(call => call[0] === 'vscode.diff'); tries++) await page.waitForTimeout(100);
  assert.equal(opened.calls.filter(call => call[0] === 'vscode.diff').length, 1);
  // A file that differs only outside the folder stays out of the root's list too when it is the same; the root lists both changes.
  await page.evaluate(request => window.changes.open(request), { kind: 'difference', left: third, under: '', title: 'root' });
  await until(() => document.querySelectorAll('.rb-gitch .rb-gitw-row[data-key$="file:src/b/Two.java"]').length === 1);
  assert.deepEqual((await texts('.rb-gitch .rb-gitw-row .rb-gitw-text')).filter(text => text.endsWith('.java')).sort(), ['One.java', 'Two.java']);

  // Rollback… of a folder lists every change with only the ones below the folder checked; the count tells the checked ones.
  const dialog = '[aria-label="Rollback Changes"]';
  const rollback = page.evaluate(() => window.shown.actions.rollbackDialog({ under: 'src/a' }));
  await page.waitForSelector(dialog);
  const checked = () => page.$$eval(`${dialog} .rb-gitw-row`, list => list.filter(row => row.querySelector('.rb-gitw-check')?.checked).map(row => row.dataset.key).filter(key => key.includes('file:')));
  assert.deepEqual((await checked()).map(key => key.slice(key.indexOf('file:'))), ['file:src/a/One.java']);
  assert.deepEqual((await texts(`${dialog} .rb-gitw-row .rb-gitw-text`)).filter(text => text.endsWith('.java')).sort(), ['One.java', 'Two.java']);
  assert.equal(await page.$eval(`${dialog} .rb-gitd-rollback-count`, node => node.textContent), '1 modified');
  await page.click(`${dialog} .rb-gitw-row[data-key$="file:src/a/One.java"] .rb-gitw-check`);
  assert.deepEqual([await page.$eval(`${dialog} .rb-gitd-rollback-count`, node => node.textContent), await page.$eval(`${dialog} .rb-dialog-primary`, node => node.disabled)], ['', true]);
  await page.click(`${dialog} .rb-dialog-button:not(.rb-dialog-primary)`); await rollback;
  assert.equal(repo.git('status', '--porcelain', '--', 'src'), 'M src/a/One.java\n M src/b/Two.java\n?? src/a/New.java');

  // Add of the folder takes New.java only.
  await page.evaluate(() => window.shown.actions.addFolder('src/a'));
  assert.equal(repo.git('status', '--porcelain', '--', 'src'), 'A  src/a/New.java\n M src/a/One.java\n M src/b/Two.java');
});
