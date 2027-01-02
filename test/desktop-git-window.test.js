'use strict';

// The Git window, its menus, dialogs and the Branches popup in a browser, over a real repository (test/helpers/git-window-page.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');
const { createActions } = require('../src/vcs/git-log-actions');
const shelf = require('../src/vcs/git-shelf');

const shelfActions = createActions(), shelfGit = root => (args, options) => shelfActions.git(root, args, options);

const runtime = browserRuntime();
const module_ = { exports: {} };
new Function('module', 'exports', 'require', buildSync({ stdin: { contents: "export * from './rocketbrainGitWindow'; export * from './rocketbrainGitDialogs';", resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' },
  bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports, require);
const { readGitView, gitWhen, gitLogTitle, gitMarkLabels, gitBranchRows, gitFileRows, gitRebaseSteps } = module_.exports;

test('dates, tab names and the labels of references are written like the original', () => {
  const now = new Date(2026, 11, 14, 13, 30), at = (...parts) => gitWhen(new Date(...parts).toISOString(), now, 'en-GB');
  assert.deepEqual([at(2026, 11, 14, 13, 29, 40), at(2026, 11, 14, 13, 28, 50), at(2026, 11, 14, 13, 10), at(2026, 11, 14, 9), at(2026, 11, 13, 18), at(2026, 0, 9, 8, 5), gitWhen('x')],
    ['Moments ago', 'A minute ago', '20 minutes ago', 'Today 09:00', 'Yesterday 18:00', '2026-01-09 08:05', '']);
  assert.deepEqual([{}, { text: 'page' }, { users: ['Solo'] }, { text: 'zzzz', users: ['Solo'] }, { branches: ['origin/cleanup'] }, { paths: ['web/login.html'] }, { period: 'Last 7 days', after: '2026-12-07' }].map(gitLogTitle),
    ['Log', 'Log: "page"', 'Log: Solo', 'Log: containing "zzzz" by Solo', 'Log: origin/cleanup', 'Log: login.html', 'Log: Last 7 days']);
  const local = { kind: 'local', name: 'main', current: true, upstream: 'origin/main' }, remote = name => ({ kind: 'remote', name }), tag = { kind: 'tag', name: 'v1' };
  assert.deepEqual([gitMarkLabels([local, remote('origin/main'), tag], false), gitMarkLabels([local, tag], true), gitMarkLabels([remote('origin/main')], false), gitMarkLabels([{ kind: 'head', name: 'HEAD' }, tag], false), gitMarkLabels([tag], false)],
    [['origin & main'], ['main', 'v1'], ['origin/main'], ['HEAD'], []]);
});

test('a saved view keeps what is valid, and the sizes stay usable', () => {
  const usual = readGitView(null);
  assert.deepEqual([usual.branches, usual.details, usual.directory, usual.widths], [true, true, true, { branches: 378, files: 266, details: 250 }]);
  assert.deepEqual(readGitView('no json'), usual);
  const view = readGitView(JSON.stringify({ hash: true, author: 'yes', people: 'Kim', searches: ['a'], widths: { branches: 20, files: 300 }, popupTags: false }));
  assert.deepEqual([view.hash, view.author, view.people, view.searches, view.widths, view.popupTags], [true, true, usual.people, ['a'], { branches: 378, files: 300, details: 250 }, false]);
});

test('branches and files stand in folders: favorites first, then folders, then the others', () => {
  const name = row => row.rows ? [row.text, row.rows.map(name)] : row.text, commit = 'a';
  const repo = { favorites: ['main', 'origin/main'], recent: ['feature/b', 'main'], refs: { head: commit, branch: 'main', remotes: ['origin'], tags: [{ name: 'v1', commit }],
    local: ['feature/a', 'feature/b', 'cleanup', 'main'].map(item => ({ name: item, commit, current: item === 'main', ahead: item === 'main' ? 3 : 0 })), remote: ['origin/cleanup', 'origin/main'].map(item => ({ name: item, remote: 'origin', commit })) } };
  assert.deepEqual(gitBranchRows(repo, { folders: true, tags: true }).map(name), ['HEAD (Current Branch)', ['Local', ['main', ['feature', ['a', 'b']], 'cleanup']], ['Remote', [['origin', ['main', 'cleanup']]]], ['Tags', ['v1']]]);
  assert.deepEqual(gitBranchRows(repo, { folders: false, tags: false, query: 'feat' }).map(name), [['Local', ['feature/a', 'feature/b']]]);
  assert.deepEqual(gitBranchRows(repo, { folders: true, tags: false, recent: true, right: true }).map(row => row.text), ['Recent', 'Local', 'Remote']);
  assert.deepEqual(gitBranchRows(repo, { folders: true, tags: true, mine: new Set(['local:cleanup']) }).map(name), [['Local', ['cleanup']]]);
  const files = [{ status: 'A', path: 'src/demo/login/Login.java' }, { status: 'R', path: 'web/new.html', previous: 'web/old.html' }, { status: 'M', path: 'a.txt' }];
  const rows = gitFileRows(files, { module: 'shop', directory: true });
  assert.deepEqual(rows.map(name), [['shop', [['src\\demo\\login', ['Login.java']], ['web', ['new.html']], 'a.txt']]]);
  assert.deepEqual([rows[0].detail, rows[0].rows[1].detail, rows[0].rows[1].rows[0].detail], ['3 files  shop', '1 file', '- renamed from old.html']);
  assert.deepEqual(gitFileRows(files, { directory: false }).map(row => [row.text, row.detail]), [['a.txt', undefined], ['Login.java', 'src\\demo\\login'], ['new.html', '- renamed from old.html']]);
});

test('the marks of Rebasing Commits become the steps that Git runs', () => {
  const row = (id, mark, text) => ({ id, message: `${id} message`, mark, text });
  assert.deepEqual(gitRebaseSteps([row('a', 'pick'), row('b', 'squash'), row('c', 'drop'), row('d', 'fixup'), row('e', 'edit')]),
    [{ action: 'pick', id: 'a' }, { action: 'fixup', id: 'b' }, { action: 'fixup', id: 'd', message: 'a message\n\nb message' }, { action: 'drop', id: 'c' }, { action: 'edit', id: 'e' }]);
  assert.deepEqual(gitRebaseSteps([row('a', 'pick', 'New words'), row('b', 'drop'), row('c', 'pick')]), [{ action: 'pick', id: 'a', message: 'New words' }, { action: 'drop', id: 'b' }, { action: 'pick', id: 'c' }]);
  assert.deepEqual(gitRebaseSteps([row('a', 'pick'), row('b', 'fixup')]), [{ action: 'pick', id: 'a' }, { action: 'fixup', id: 'b' }]);
});

// main with three commits that the remote lacks, and a branch with one of its own.
async function project(t) {
  const item = await repository(t), { git, commit, folder } = item;
  await commit('First files', { 'src/App.java': 'class App {}\n', 'web/index.html': '<p>\n' });
  git('tag', 'v1.0');
  git('init', '-q', '--bare', path.join(folder, 'remote.git')); git('remote', 'add', 'origin', path.join(folder, 'remote.git')); git('push', '-q', '-u', 'origin', 'main');
  git('checkout', '-q', '-b', 'feature/login'); await commit('Login page', { 'web/login.html': '<form>\n' }, 'Alpha Kim <alpha@example.invalid>');
  git('checkout', '-q', 'main');
  for (const name of ['One', 'Two', 'Three']) await commit(name, { [`src/${name}.java`]: `class ${name} {}\n` });
  return item;
}
async function open(t, item, options = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  // A test that ran out of time before this line has nobody left who closes the browser, and the run would wait for it.
  if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); }
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: item.root, ...options }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  // One look at the page: $$eval finds the nodes first and reads them in a second step, when the window may have drawn new ones.
  const texts = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(node => node.textContent.trim()), selector);
  const box = selector => page.$eval(selector, node => { const { x, y, width, height } = node.getBoundingClientRect(); return [x, y, width, height].map(Math.round); });
  // Each step starts several Git programs, and starting one can take two seconds on a busy computer.
  const commits = () => texts('.rb-gitw-table .rb-gitw-title'), until = (run, argument) => page.waitForFunction(run, argument, { timeout: 60000 });
  // The rows of the open menu. A minus marks the ones that cannot be used.
  const menu = () => page.$$eval('.rb-tool-window-context-menu [role^=menuitem]', list => list.filter(node => node.getClientRects().length).map(node => { const copy = node.cloneNode(true); for (const key of copy.querySelectorAll('kbd, .rb-tool-window-context-key, .rb-tool-window-context-shortcut')) key.remove(); return `${node.disabled ? '-' : ''}${copy.textContent.trim()}`; }));
  const entry = name => page.locator('.rb-tool-window-context-menu [role^=menuitem]', { hasText: name }).first();
  const commitRow = name => page.locator('.rb-gitw-commit', { has: page.locator(`.rb-gitw-title:text-is("${name}")`) }).first();
  const branch = name => page.locator('.rb-gitw-branches .rb-gitw-text', { hasText: name }).first();
  const choose = async (name, title) => { await commitRow(name).click({ button: 'right' }); await entry(title).click(); };
  const noted = title => until(title => window.notes.some(note => note.title === title), title);
  return { page, texts, box, commits, until, menu, entry, commitRow, branch, choose, noted, notes: () => page.evaluate('window.notes'), ...opened };
}
const aside = page => page.mouse.click(900, 10);
const settle = async check => { for (let wait = 0; wait < 100 && !check(); wait++) await new Promise(done => setTimeout(done, 100)); };

test('the Log tab stands as recorded and shows what is selected', { skip: runtime.skip, timeout: 300000 }, async t => {
  const { page, texts, box, commits, commitRow, until, calls } = await open(t, await project(t));
  assert.deepEqual(await texts('.rb-gitw-tabs [role=tab]'), ['Log', 'Console']);
  assert.deepEqual(await texts('.rb-gitw-branches .rb-gitw-text'), ['HEAD (Current Branch)', 'Local', 'main', 'feature', 'login', 'Remote', 'origin', 'main', 'Tags', 'v1.0']);
  assert.deepEqual(await commits(), ['Three', 'Two', 'One', 'Login page', 'First files']);
  // Toolbar 38, branches 378, a line, the log, a line, files and details 266 (now.png: 49, 88, 467, 1086, 1352).
  assert.deepEqual([(await box('.rb-gitw-side')).slice(0, 3), (await box('.rb-gitw-branches')).slice(0, 3), (await box('.rb-gitw-right')).slice(0, 3)], [[0, 41, 38], [38, 41, 378], [1037, 41, 266]]);
  assert.deepEqual([(await box('.rb-gitw-bar-log'))[3], (await box('.rb-gitw-text-filter')).slice(2), (await box('.rb-gitw-commit'))[3], (await box('.rb-gitw-row'))[3], (await box('.rb-gitw-details'))[3]], [38, [218, 30], 26, 24, 250]);
  assert.deepEqual(await texts('.rb-gitw-bar-log > .rb-gitw-chips > button'), ['Branch', 'User', 'Date', 'Paths'], 'every filter fits at the recorded width');
  assert.deepEqual(await texts('.rb-gitw-right .rb-gitw-blank'), ['Select commit to view changes', 'No commits selected']);
  assert.equal(await page.$$eval('.rb-gitw-here', list => list.length), 4, 'what HEAD reaches has a background');
  await commitRow('Login page').click();
  await until(() => document.querySelector('.rb-gitw-inside')?.textContent);
  assert.deepEqual(await texts('.rb-gitw-files .rb-gitw-text'), ['work', 'web', 'login.html']);
  const [message, meta, inside] = await Promise.all(['.rb-gitw-message', '.rb-gitw-meta', '.rb-gitw-inside'].map(texts));
  assert.match(meta[0], /^[0-9a-f]{8} Alpha Kim <alpha@example\.invalid> on \d{4}-\d\d-\d\d at .+, committed by Solo <solo@example\.invalid> on /);
  assert.deepEqual([message, inside], [['Login page'], ['In 1 branch: feature/login']]);
  await page.locator('.rb-gitw-files .rb-gitw-text', { hasText: 'login.html' }).dblclick();
  for (let tries = 0; tries < 40 && !calls.some(call => call[0] === 'vscode.diff'); tries++) await page.waitForTimeout(100);
  const diff = calls.find(call => call[0] === 'vscode.diff');
  assert.deepEqual([diff[1], diff[3]], ['rocketbrain-no-revision:/web/login.html', 'Repository Diff: login.html']);
  assert.match(diff[2], /^git:.*login\.html@[0-9a-f]{40}$/);
  // Left and Right walk along the graph, Up and Down along the rows.
  await commitRow('One').click();
  for (const [key, name] of [['ArrowLeft', 'Two'], ['ArrowUp', 'Three'], ['ArrowRight', 'Two'], ['ArrowRight', 'One'], ['ArrowRight', 'First files']]) {
    await page.keyboard.press(key);
    await until(name => document.querySelector('.rb-gitw-commit[aria-selected=true] .rb-gitw-title')?.textContent === name, name);
  }
  await page.keyboard.press('Shift+ArrowUp');
  await until(() => [...document.querySelectorAll('.rb-gitw-commit[aria-selected=true] .rb-gitw-title')].map(node => node.textContent).join() === 'Login page,First files');
  // Hide Git Branches leaves a strip.
  await page.click('[aria-label="Hide Git Branches"]');
  assert.deepEqual([await page.isVisible('.rb-gitw-branches'), await texts('.rb-gitw-strip'), JSON.parse(await page.evaluate('window.stored')).branches], [false, ['Branches'], false]);
  await page.click('.rb-gitw-strip');
  assert.equal(await page.isVisible('.rb-gitw-branches'), true);
});

test('a commit that is asked for while the window opens is chosen when the log is there', { skip: runtime.skip, timeout: 300000 }, async t => {
  const item = await project(t), { page, texts, until } = await open(t, item, { commit: item.git('rev-parse', 'feature/login').trim() });
  await until(() => document.querySelector('.rb-gitw-message')?.textContent === 'Login page'); await page.waitForTimeout(700);
  assert.deepEqual([await texts('.rb-gitw-commit[aria-selected=true] .rb-gitw-title'), await texts('.rb-gitw-message')], [['Login page'], ['Login page']]);
});

test('filters change the log, the name of its tab, and can be reset together', { skip: runtime.skip, timeout: 420000 }, async t => {
  const { page, texts, until, menu, entry, branch } = await open(t, await project(t)), all = ['Three', 'Two', 'One', 'Login page', 'First files'];
  const now = (...names) => until(names => [...document.querySelectorAll('.rb-gitw-table .rb-gitw-title')].map(node => node.textContent).join() === names, names.join()), tabs = () => texts('.rb-gitw-tabs [role=tab]');
  // Ctrl+L goes from the commits to the text filter, as in both keymaps.
  await page.click('.rb-gitw-commit'); await page.keyboard.press('Control+l'); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Text or hash');
  await page.keyboard.type('page'); await page.keyboard.press('Enter');
  await now('Login page');
  assert.deepEqual([await texts('.rb-gitw-title mark'), (await tabs())[0]], [['page'], 'Log: "page"']);
  await page.click('[aria-label="User"]');
  assert.deepEqual(await menu(), ['Select…', 'me']);
  await entry('me').click(); await now();
  assert.deepEqual([(await tabs())[0], (await texts('.rb-gitw-table .rb-gitw-blank'))[0]], ['Log: containing "page" by Solo', 'No commits matching filtersReset filters']);
  await page.click('text=Reset filters'); await now(...all);
  await page.click('[aria-label="Branch"]');
  assert.deepEqual((await menu()).slice(0, 4), ['Select…', 'HEAD', 'main', 'origin/main']);
  await entry('origin/main').click(); await now('First files');
  await page.click('[aria-label="Branch: origin/main"] > .codicon-close'); await now(...all);
  await branch('login').dblclick(); await now('Login page', 'First files');
  // A second log tab has filters of its own.
  await page.click('[aria-label="Open New Git Log Tab"]'); await now(...all);
  assert.deepEqual(await tabs(), ['Log: feature/login', 'Console', 'Log']);
  await page.click('[aria-label="Go to Hash/Branch/Tag"]'); await page.keyboard.type('feature/login'); await page.keyboard.press('Enter');
  await until(() => document.querySelector('.rb-gitw-commit[aria-selected=true] .rb-gitw-title')?.textContent === 'Login page');
  assert.equal(await page.isVisible('.rb-gitw-popup'), false);
  await page.click('[aria-label="Go to Hash/Branch/Tag"]'); await page.keyboard.type('nothing'); await page.keyboard.press('Enter'); await page.waitForSelector('.rb-gitw-popup .rb-gitw-wrong');
  await page.keyboard.press('Escape');
  await page.locator('.rb-gitw-tabs [role=tab]').nth(2).locator('[aria-label="Close Tab"]').click();
  assert.deepEqual(await tabs(), ['Log: feature/login', 'Console']);
});

test('menus offer what the selection allows, and their actions change the repository', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { git } = item, { page, texts, commits, until, menu, entry, branch, commitRow, choose, noted, notes } = await open(t, item);
  await commitRow('Three').click({ button: 'right' });
  assert.deepEqual(await menu(), ['Copy Revision Number', '-Add to Agent Context', 'Create Patch…', '-Cherry-Pick', 'Checkout Revision', 'Show Repository at Revision', 'Compare with Local', 'Reset Current Branch to Here…', 'Revert Commit', 'Undo Commit…',
    'Edit Commit Message…', 'Fixup…', 'Squash Into…', 'Drop Commit', 'Interactively Rebase from Here…', 'Push All up to Here…', "Branch 'main'", 'New Branch…', 'New Tag…', '-Go to Child Commit', 'Go to Parent Commit']);
  await aside(page);
  await commitRow('First files').click({ button: 'right' });
  const pushed = await menu();
  assert.deepEqual(['Edit Commit Message…', 'Undo Commit…', 'Interactively Rebase from Here…'].map(name => pushed.includes(`-${name}`)), [true, true, true], 'a commit of the remote is not rewritten');
  await aside(page);
  await branch(/^login$/).click({ button: 'right' });
  assert.deepEqual(await menu(), ['Checkout', "New Branch from 'feature/login'…", "Checkout and Rebase onto 'main'", "Compare with 'main'", 'Show Diff with Working Tree', "Rebase 'main' onto 'feature/login'", "Merge 'feature/login' into 'main'", "New Worktree from 'feature/login'…", 'Push…', 'Rename…', 'Delete']);
  // Delete, and back from the message.
  await entry(/^Delete/).click(); await noted('Deleted Branch: feature/login');
  assert.deepEqual((await notes())[0], { kind: 'info', title: 'Deleted Branch: feature/login', text: 'Unmerged commits were discarded', links: ['Restore', 'View Commits'] });
  assert.equal(git('branch', '--list', 'feature/login'), '');
  await until(() => document.querySelectorAll('.rb-gitw-commit').length === 4);
  await page.evaluate('window.noteLinks[0].run()');
  await until(() => [...document.querySelectorAll('.rb-gitw-branches .rb-gitw-text')].some(node => node.textContent === 'login') && document.querySelectorAll('.rb-gitw-commit').length === 5);
  assert.match(git('branch', '--list', 'feature/login'), /feature\/login/);
  // New Branch from a commit: a name that is taken cannot be used.
  await choose('Two', 'New Branch…');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await page.isDisabled('.rb-gitd .rb-dialog-primary')], [[`Create Branch from ${git('rev-parse', 'main~1').slice(0, 8)}`], true]);
  await page.keyboard.type('main');
  assert.deepEqual([await page.isDisabled('.rb-gitd .rb-dialog-primary'), (await texts('.rb-gitd-error'))[0]], [true, "'main' is already a branch. Choose another name or overwrite it."]);
  await page.fill('.rb-gitd .rb-dialog-input', 'fix'); await page.keyboard.press('Enter'); await noted('Checked out new branch fix');
  assert.equal(git('branch', '--show-current'), 'fix');
  await until(() => document.querySelectorAll('.rb-gitw-here').length === 3);
  await choose('Login page', 'Cherry-Pick'); await noted('Cherry-pick successful');
  assert.equal(git('log', '-1', '--format=%s'), 'Login page');
  // A merge that stops at a conflict, and Abort.
  git('checkout', '-q', '-B', 'other', 'main~3'); await item.commit('Other One', { 'src/One.java': 'class Other {}\n' }); git('checkout', '-q', 'main');
  await page.evaluate('window.shown.reload()'); await until(() => [...document.querySelectorAll('.rb-gitw-branches .rb-gitw-text')].some(node => node.textContent === 'other'));
  await branch(/^other$/).click({ button: 'right' }); await entry("Merge 'other' into 'main'").click();
  // Conflicts opens by itself (test/desktop-git-conflicts.test.js); closed with a file left, it says what to do next.
  const conflicts = page.getByRole('dialog', { name: 'Conflicts', exact: true }); await conflicts.getByRole('button', { name: 'Close', exact: true }).click(); await noted('Merge stopped');
  const stopped = (await notes()).at(-1);
  assert.deepEqual([stopped.text, stopped.links], ['Conflicts in src/One.java', ['Resolve…', 'Continue', 'Abort']]);
  await page.evaluate('window.noteLinks[2].run()'); await noted('Aborted the merge');
  assert.equal(git('status', '--porcelain'), '');
  // Two branches can be compared: a tab with what only one of them has.
  await branch(/^other$/).click(); await page.click('[aria-label="Compare with Current"]');
  await until(() => document.querySelectorAll('.rb-gitw-compare .rb-gitw-title').length === 4);
  assert.deepEqual([(await texts('.rb-gitw-tabs [role=tab]')).at(-1), await texts('.rb-gitw-banner'), await commits()], ['Compare: other and main', ['Commits in other that are not in main', 'Commits in main that are not in other'], ['Other One', 'Three', 'Two', 'One']]);
});

test('commits are dropped, squashed and reworded in their dialogs', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { git } = item, { page, texts, until, entry, choose, noted, commitRow, branch } = await open(t, item), subjects = () => git('log', '--format=%s').split('\n');
  const last = selector => page.locator('.rb-gitd').last().locator(selector);
  // Shift+F6 is the second key of Edit Commit Message… and of Rename… in both keymaps.
  await commitRow('Three').click(); await page.keyboard.press('Shift+F6'); await page.waitForSelector('.rb-gitd-message-text');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await page.inputValue('.rb-gitd-message-text')], [['Edit Commit Message'], 'Three']);
  await page.keyboard.press('Escape'); await until(() => !document.querySelector('.rb-gitd'));
  await branch(/^login$/).click(); await page.keyboard.press('Shift+F6'); await page.waitForSelector('.rb-gitd .rb-dialog-input');
  assert.equal(await page.inputValue('.rb-gitd .rb-dialog-input'), 'feature/login');
  await page.keyboard.press('Escape'); await until(() => !document.querySelector('.rb-gitd'));
  await choose('Two', 'Drop Commit');
  assert.deepEqual([await texts('.rb-gitd-text'), await texts('.rb-gitd .rb-dialog-choice')], [["Drop 1 commit from the 'main' branch?"], ["Don't ask again"]]);
  await page.click('.rb-gitd .rb-dialog-primary'); await noted('Dropped 1 commit');
  assert.deepEqual(subjects(), ['Three', 'One', 'First files']);
  await until(() => document.querySelectorAll('.rb-gitw-here').length === 3);
  await page.evaluate('window.noteLinks[0].run()'); await until(() => document.querySelectorAll('.rb-gitw-here').length === 4);
  assert.deepEqual(subjects(), ['Three', 'Two', 'One', 'First files']);
  // Rebasing Commits lists the oldest first. Squash joins the row above, a message can be written.
  await choose('One', 'Interactively Rebase from Here…'); await page.waitForSelector('.rb-gitd-rebase-row');
  assert.deepEqual([await texts('.rb-gitd-rebase-row'), await texts('.rb-gitd-rebase .rb-gitd-tools > .rb-dialog-button'), await page.$eval('.rb-gitd', node => [node.offsetWidth, node.offsetHeight])], [['One', 'Two', 'Three'], ['Reword', 'Squash', 'Drop'], [1016, 650]]);
  await page.click('.rb-gitd-rebase-row >> nth=1'); await page.click('.rb-gitd-word-split'); await page.click('.rb-gitd-rebase-row >> nth=2'); await page.keyboard.press('F2');
  await until(() => document.querySelectorAll('.rb-gitd').length === 2); await page.fill('.rb-gitd-message-text', 'Third'); await last('.rb-dialog-primary').click();
  assert.deepEqual(await texts('.rb-gitd-rebase-row'), ['One', 'Twosquash', 'Thirdreword']);
  await page.click('.rb-gitd .rb-dialog-primary'); await noted('Rebased 3 commits');
  assert.deepEqual([subjects(), git('log', '-1', '--format=%B', 'HEAD~1').trim()], [['Third', 'One', 'First files'], 'One\n\nTwo']);
  // Several commits at once, in one message.
  await until(() => [...document.querySelectorAll('.rb-gitw-title')].some(node => node.textContent === 'Third'));
  await commitRow('Third').click(); await commitRow('One').click({ modifiers: ['Control'] }); await commitRow('One').click({ button: 'right' }); await entry('Squash Commits…').click();
  await page.waitForSelector('.rb-gitd-message-text');
  assert.equal(await page.inputValue('.rb-gitd-message-text'), 'One\n\nTwo\n\nThird');
  await page.fill('.rb-gitd-message-text', 'All'); await page.keyboard.press('Control+Enter'); await noted('Squashed 2 commits');
  assert.deepEqual([subjects(), git('status', '--porcelain')], [['All', 'First files'], '']);
});

test('Push Commits shows what would be sent and sends it, and Git Remotes keeps the list', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { git } = item, { page, texts, until, entry, noted } = await open(t, item), last = selector => page.locator('.rb-gitd').last().locator(selector);
  const files = count => until(count => document.querySelectorAll('.rb-gitd-push-side .rb-gitw-text').length === count, count);
  await page.evaluate('void window.shown.actions.push()'); await page.waitForSelector('.rb-gitd-push');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await texts('.rb-gitd-push-head'), await texts('.rb-gitd-push-row'), await page.$eval('.rb-gitd', node => [node.offsetWidth, node.offsetHeight])], [['Push Commits to work'], ['main → origin : main'], ['Three', 'Two', 'One'], [816, 549]]);
  await files(5);
  assert.deepEqual(await texts('.rb-gitd-push-side .rb-gitw-text'), ['work', 'src', 'One.java', 'Three.java', 'Two.java']);
  await page.click('.rb-gitd-push-row >> nth=0'); await files(3);
  await page.click('.rb-gitd .rb-dialog-primary'); await noted('Pushed 3 commits to origin/main');
  assert.equal(git('rev-parse', 'origin/main'), git('rev-parse', 'main'));
  // Another target is a new branch on the remote; the menu beside Push can force it.
  await page.evaluate('void window.shown.actions.push("feature/login")'); await page.waitForSelector('.rb-gitd-new'); await page.click('.rb-gitd-push-head [aria-label="Target branch"]'); await page.keyboard.type('login'); await page.keyboard.press('Enter');
  await until(() => document.querySelector('.rb-gitd-push-head')?.textContent === 'feature/login → origin : loginNew');
  await page.click('.rb-gitd-split'); await entry('Force Push').click(); await page.getByRole('alertdialog', { name: 'Force Push', exact: true }).getByRole('button', { name: 'Force Push', exact: true }).click(); await noted('Pushed 1 commit to origin/login');
  assert.equal(git('rev-parse', 'origin/login'), git('rev-parse', 'feature/login'));
  await page.evaluate('void window.shown.actions.remotes()'); await page.waitForSelector('.rb-gitd-row'); await page.click('.rb-gitd [aria-label="Add"]');
  await last('.rb-dialog-input').nth(0).fill('second'); await last('.rb-dialog-input').nth(1).fill(path.join(item.folder, 'remote.git')); await last('.rb-dialog-primary').click();
  await until(() => document.querySelectorAll('.rb-gitd-row').length === 2);
  assert.deepEqual(git('remote').split(/\r?\n/), ['origin', 'second']);
  await page.click('.rb-gitd-row >> nth=1'); await page.click('.rb-gitd [aria-label="Remove"]'); await page.waitForSelector('.rb-gitd-message'); await last('.rb-dialog-primary').click();
  await until(() => document.querySelectorAll('.rb-gitd-row').length === 1);
  assert.equal(git('remote'), 'origin');
});

test('Pull…, Merge…, Reset HEAD… and Stash Changes… of the Git menu run Git with what their dialogs hold', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { git, commit } = item;
  git('push', '-q', 'origin', 'feature/login:shared');
  git('checkout', '-q', '-b', 'side', 'v1.0'); await commit('Side note', { 'side.txt': 'side\n' }); git('checkout', '-q', 'main');
  const { page, texts, until, noted, box } = await open(t, item);
  const popup = () => page.click('.rb-gitd-run-options'), option = flag => page.locator(`.rb-gitd-popup-row[data-flag="${flag}"]`);
  const flags = () => texts('.rb-gitd-tag'), off = () => page.$$eval('.rb-gitd-popup-row:disabled', list => list.map(node => node.dataset.flag));
  // Pull: the remote of the branch, the branch, and the options as tags; one that does not go with a chosen one is off.
  await page.evaluate('void window.shown.actions.pullDialog()'); await page.waitForSelector('.rb-gitd-run');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await texts('.rb-gitd-run-command'), await page.$eval('.rb-gitd-run-remote', node => node.value), await page.$eval('.rb-gitd-run-branch', node => node.value)],
    [['Pull to main'], ['git pull'], 'origin', 'main']);
  await popup();
  assert.deepEqual(await texts('.rb-gitd-popup-flag'), ['--rebase', '--ff-only', '--no-ff', '--squash', '--no-commit', '--no-verify']);
  await option('--rebase').click();
  assert.deepEqual([await flags(), await off()], [['--rebase'], ['--ff-only', '--no-ff', '--squash', '--no-commit']]);
  await page.keyboard.press('Escape'); await until(() => !document.querySelector('.rb-gitd-popup'));
  await page.click('.rb-gitd-tag-drop'); assert.deepEqual(await flags(), []);
  await popup(); await option('--no-ff').click(); await page.keyboard.press('Escape');
  await page.fill('.rb-gitd-run-branch', 'shared'); await page.click('.rb-gitd .rb-dialog-primary'); await noted('Pulled origin/shared into main');
  assert.equal(git('rev-list', '--parents', '-1', 'HEAD').split(' ').length, 3);
  // Merge: -m asks for the message, and Merge waits for it.
  await page.evaluate('void window.shown.actions.mergeDialog()'); await page.waitForSelector('.rb-gitd-run');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await texts('.rb-gitd-run-command'), await page.$$eval('.rb-gitd-run-remote', list => list.length)], [['Merge into main'], ['git merge'], 0]);
  await page.waitForTimeout(100); const corner = await box('.rb-gitd');
  await popup();
  assert.deepEqual(await texts('.rb-gitd-popup-flag'), ['--no-ff', '--ff-only', '--squash', '-m', '--no-commit', '--no-verify', '--allow-unrelated-histories']);
  await option('-m').click(); assert.deepEqual([await flags(), await off()], [['-m'], ['--no-commit']]);
  // The dialog grows down from where it stood, and the message field shows several lines.
  const grown = await box('.rb-gitd');
  assert.deepEqual([grown[0], grown[1], grown[3] > corner[3] + 70, (await box('.rb-gitd-run-message textarea'))[3]], [corner[0], corner[1], true, 70]);
  await page.keyboard.press('Escape');
  await page.fill('.rb-gitd-run-branch', 'side');
  assert.equal(await page.$eval('.rb-gitd .rb-dialog-primary', node => node.disabled), true);
  await page.fill('.rb-gitd-run-message textarea', 'Join the side note'); await page.click('.rb-gitd .rb-dialog-primary'); await noted('Merged side to main');
  assert.equal(git('log', '-1', '--format=%s'), 'Join the side note');
  const merged = git('rev-parse', 'HEAD'), before = git('rev-parse', 'HEAD^1');
  // Reset HEAD: the type and the commit.
  await page.evaluate('void window.shown.actions.resetHead()'); await page.waitForSelector('.rb-gitd-reset-type');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await texts('.rb-gitd-label'), await page.$eval('.rb-gitd-reset-type', node => [...node.options].map(option => option.textContent)),
    await page.$eval('.rb-gitd [aria-label="To Commit"]', node => node.value)], [['Reset Head'], ['Git Root:', 'Current Branch:', 'Reset Type:', 'To Commit:'], ['Mixed', 'Soft', 'Hard'], 'HEAD']);
  await page.selectOption('.rb-gitd-reset-type', 'soft'); await page.fill('.rb-gitd [aria-label="To Commit"]', 'HEAD~1'); await page.click('.rb-gitd .rb-dialog-primary');
  await until(() => !document.querySelector('.rb-gitd-reset-type'));
  // The dialog closes before Git ends.
  await settle(() => git('rev-parse', 'HEAD') === before);
  assert.equal(git('rev-parse', 'HEAD'), before); assert.notEqual(before, merged);
  assert.equal(git('diff', '--cached', '--name-only'), 'side.txt');
  // Stash: the message, Keep index and Include untracked.
  fs.writeFileSync(path.join(item.root, 'loose.txt'), 'loose\n');
  await page.evaluate('void window.shown.actions.stashDialog()'); await page.waitForSelector('.rb-gitd-stash-message');
  assert.equal((await box('.rb-gitd-stash-message'))[3], 58);
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await texts('.rb-gitd .rb-dialog-choice-label'), await texts('.rb-gitd .rb-dialog-primary')], [['Stash'], ['Keep index', 'Include untracked'], ['Create Stash']]);
  await page.fill('.rb-gitd-stash-message', 'Put aside'); await page.click('.rb-gitd .rb-dialog-choice >> nth=1'); await page.click('.rb-gitd .rb-dialog-primary');
  await until(() => !document.querySelector('.rb-gitd-stash-message'));
  await settle(() => git('stash', 'list'));
  assert.equal(git('stash', 'list'), 'stash@{0}: On main: Put aside');
  assert.equal(git('status', '--porcelain'), '');
});

test('Rebase… of the Git menu adds fields for another branch and --onto, and rebases with the options chosen', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { git } = item, { page, texts, until, noted } = await open(t, item);
  const popup = () => page.click('.rb-gitd-run-options'), option = id => page.locator(`.rb-gitd-popup-row[data-flag="${id}"]`);
  const state = () => page.evaluate(() => ({ width: document.querySelector('.rb-gitd').offsetWidth, fields: [...document.querySelectorAll('.rb-gitd-run')].map(row => [...row.querySelectorAll('input')].filter(node => node.getClientRects().length).map(node => node.placeholder + (node.disabled ? ' (off)' : ''))),
    tags: [...document.querySelectorAll('.rb-gitd-tag')].map(node => node.textContent), off: [...document.querySelectorAll('.rb-gitd-popup-row:disabled')].map(node => node.dataset.flag), ok: !document.querySelector('.rb-gitd .rb-dialog-primary').disabled }));
  await page.evaluate('void window.shown.actions.rebaseDialog()'); await page.waitForSelector('.rb-gitd-run');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await texts('.rb-gitd-run-command'), await state()], [['Rebase'], ['git rebase'], { width: 495, fields: [['branch or hash'], []], tags: [], off: [], ok: false }]);
  await popup();
  assert.deepEqual(await page.$$eval('.rb-gitd-popup-row', list => list.map(node => node.dataset.flag)), ['branch', '--onto', '--rebase-merges', '--keep-empty', '--root', '--interactive', '--update-refs', '--autosquash', '--no-autosquash']);
  // --root needs no base; --autosquash turns --no-autosquash off; the other branch is a field, not a tag.
  await option('--root').click(); assert.deepEqual(await state(), { width: 495, fields: [['branch or hash (off)'], []], tags: ['--root'], off: [], ok: true });
  await option('--root').click(); await option('--autosquash').click(); await option('branch').click();
  assert.deepEqual(await state(), { width: 565, fields: [['branch or hash', 'source branch'], []], tags: ['--autosquash'], off: ['--no-autosquash'], ok: false });
  await option('--onto').click();
  assert.deepEqual((await state()).fields, [['new base (branch or hash)'], ['old base (branch or hash)', 'source branch']]);
  assert.equal((await state()).width, 630);
  await option('--onto').click(); await page.keyboard.press('Escape'); await until(() => !document.querySelector('.rb-gitd-popup'));
  // Typed key by key, the fields keep their focus.
  await page.click('.rb-gitd [aria-label="Base"]'); await page.keyboard.type('main');
  await page.click('.rb-gitd [aria-label="Source branch"]'); await page.keyboard.type('feature/login');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.rb-gitd-run-branch')].filter(node => node.getClientRects().length).map(node => node.value).concat(document.activeElement.getAttribute('aria-label'))),
    ['main', 'feature/login', 'Source branch']);
  await page.click('.rb-gitd .rb-dialog-primary'); await noted('Rebased feature/login on main');
  assert.equal(git('rev-parse', 'feature/login^'), git('rev-parse', 'main'));
  assert.equal(git('log', '-1', '--format=%s', 'feature/login'), 'Login page');
});

test('Git ▸ Current File ▸ Show Diff compares the file with HEAD, and Show History opens its History tab on HEAD', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { page, texts, calls, until } = await open(t, item);
  await page.evaluate("window.shown.actions.currentFileDiff('src/App.java')");
  for (let tries = 0; tries < 40 && !calls.some(call => call[0] === 'vscode.diff'); tries++) await page.waitForTimeout(100);
  const diff = calls.find(call => call[0] === 'vscode.diff');
  assert.match(diff[1], /^git:.*App\.java@HEAD$/);
  assert.deepEqual([/^file:.*[\\/]src[\\/]App\.java$/.test(diff[2]), diff[3]], [true, 'App.java'], 'the working file on the right');
  await page.evaluate("window.shown.showHistory({ file: 'src/App.java', id: null })");
  await until(() => [...document.querySelectorAll('.rb-gitw-tabs [role=tab]')].some(node => node.textContent.includes('History: App.java')));
  await until(() => document.querySelectorAll('.rb-gitw-main .rb-gitw-commit').length);
  assert.deepEqual(await texts('.rb-gitw-main .rb-gitw-chip'), ['Branch: HEAD']);
});

test('a History tab has Show All Affected Files, View Options and Show in Git Log, and the Changes tool window shows the files of a commit', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { page, texts, calls, until, menu, entry } = await open(t, item);
  const marks = () => page.$$eval('.rb-tool-window-context-menu [role=menuitemcheckbox]', list => list.map(node => node.getAttribute('aria-checked')));
  const [id] = item.git('log', '-1', '--format=%H', '--', 'src/App.java').split('\n');
  await page.evaluate("window.shown.showHistory({ file: 'src/App.java', id: null })");
  await until(() => document.querySelector('.rb-gitw-main .rb-gitw-commit[aria-selected=true]'));
  // IntelliJ IDEA 2026.3 (_local/qa-0351/observed.md): Branch, Refresh, Show Diff, Show All Affected Files, View Options; Show in Git Log at the right.
  assert.deepEqual(await page.$$eval('.rb-gitw-main > .rb-gitw-tools > button[aria-label]', list => list.map(node => node.getAttribute('aria-label'))), ['Refresh', 'Show Diff', 'Show All Affected Files', 'View Options', 'Show in Git Log']);
  await page.click('.rb-gitw-main [aria-label="View Options"]');
  assert.deepEqual([await texts('.rb-tool-window-context-menu .rb-tool-window-context-caption'), await menu(), await marks()],
    [['Show', 'Columns', 'Layout'], ['Commit Timestamp', 'Author', 'Hash', 'Date', 'GPG Signature', 'Show Details', '-Show Diff Preview', 'Diff Preview Location'], ['false', 'true', 'false', 'true', 'false', 'false', 'false', 'false', 'false']]);
  await entry('Hash').click(); await page.keyboard.press('Escape');
  await page.click('.rb-gitw-main [aria-label="View Options"]'); await entry('Author').click(); await page.keyboard.press('Escape');
  await until(() => !document.querySelector('.rb-gitw-main .rb-gitw-commit .rb-gitw-author'));
  assert.deepEqual(await page.$$eval('.rb-gitw-main .rb-gitw-commit[aria-selected=true] > span', list => list.map(node => node.className)), ['rb-gitw-hash', 'rb-gitw-date', 'rb-gitw-subject']);
  assert.deepEqual(JSON.parse(await page.evaluate('window.stored')).historyHash, true, 'the choice is kept with the window');
  await page.click('.rb-gitw-main [aria-label="Show All Affected Files"]');
  assert.deepEqual(calls.filter(call => call[0] === 'affected'), [['affected', { kind: 'paths', id, path: 'src/App.java' }]]);
  // The key of the button in both keymaps, with the focus in the commits.
  await page.click('.rb-gitw-main .rb-gitw-commit[aria-selected=true]'); await page.keyboard.press('Alt+Shift+A'); await page.waitForTimeout(30);
  assert.deepEqual(calls.filter(call => call[0] === 'affected').map(call => call[1].id), [id, id]);
  await page.click('.rb-gitw-main [aria-label="Show in Git Log"]');
  await until(() => document.querySelector('.rb-gitw-tabs [role=tab][aria-selected=true]')?.textContent === 'Log');
  await until(id => document.querySelector('.rb-gitw-table .rb-gitw-commit[aria-selected=true] .rb-gitw-title')?.textContent === 'First files', id);
  // The Changes tool window takes the place of the Git window here: one tab, the files of the commit with the history's file chosen.
  await page.evaluate(() => {
    const title = document.querySelector('.rb-tool-header-options'), body = document.querySelector('.pane-body');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.changes = gitw.createGitChangesWindow({ root: document.querySelector('.monaco-workbench'), make: kind => window.shown.details(kind), history: (file, id) => void window.outside('history', file, id),
      show: () => window.outside('showChanges'), hide: () => void window.outside('hideChanges'), opened: open => void window.outside('opened', open) });
    window.changes.header(title, true); window.changes.attach(body);
  });
  await page.evaluate(request => window.changes.open(request), { kind: 'paths', id, path: 'src/App.java' });
  assert.deepEqual(await texts('.rb-gitw-tabs [role=tab]'), [`Paths Affected by Commit ${id.slice(0, 8)}`]);
  assert.deepEqual(await page.$$eval('.rb-gitch .rb-gitw-tools > button', list => list.filter(node => !node.hidden).map(node => node.getAttribute('aria-label'))), ['Show Diff', 'Revert Selected Changes', 'History Up to Here', 'Group By', 'Expand All', 'Collapse All']);
  assert.equal(await page.$eval('.rb-gitch .rb-gitw-row[aria-selected=true]', node => node.dataset.key), 'file:src/App.java');
  assert.equal(await page.evaluate(() => document.activeElement?.closest('.rb-gitch .rb-gitw-tree') !== null), true, 'the tree takes the focus');
  assert.deepEqual([await texts('.rb-gitch .rb-gitw-message b'), (await texts('.rb-gitch .rb-gitw-meta'))[0].startsWith(id.slice(0, 8))], [['First files'], true]);
  assert.deepEqual(calls.filter(call => ['showChanges', 'opened'].includes(call[0])), [['opened', true], ['showChanges']]);
  // Group By and the file menu of the Changes tool window.
  await page.click('.rb-gitch [aria-label="Group By"]');
  assert.deepEqual([await texts('.rb-tool-window-context-menu .rb-tool-window-context-caption'), await menu()], [['Group By'], ['Directory', 'Module']]);
  await page.keyboard.press('Escape');
  await page.click('.rb-gitch .rb-gitw-row[aria-selected=true]', { button: 'right' });
  assert.deepEqual(await menu(), ['Show Diff', 'Show Diff in a New Tab', 'Compare with Local', '-Compare Before with Local', 'Edit Source', 'Open Repository Version', 'Revert Selected Changes', 'Cherry-Pick Selected Changes',
    'Create Patch…', 'Get from Revision', 'History Up to Here', 'Copy Revision Number']);
  await entry('History Up to Here').click();
  for (let tries = 0; tries < 40 && !calls.some(call => call[0] === 'reveal'); tries++) await page.waitForTimeout(100);
  assert.deepEqual(calls.filter(call => call[0] === 'reveal'), [['reveal']]);
  // Another one takes the place of the tab; from History for Selection the message stands alone.
  await page.evaluate(request => window.changes.open(request), { kind: 'changes', id, path: 'web/index.html' });
  assert.deepEqual(await texts('.rb-gitw-tabs [role=tab]'), [`Changes in ${id.slice(0, 8)}`]);
  assert.deepEqual([await texts('.rb-gitch .rb-gitw-message'), await page.$$eval('.rb-gitch .rb-gitw-meta, .rb-gitch .rb-gitw-message b', list => list.length)], [['First files'], 0]);
  assert.equal(await page.$eval('.rb-gitch .rb-gitw-row[aria-selected=true]', node => node.dataset.key), 'file:web/index.html');
  // Closing the tab hides the window, whose button goes away.
  await page.click('.rb-gitw-tabs .rb-terminal-tab-close');
  assert.deepEqual([await texts('.rb-gitw-tabs [role=tab]'), calls.filter(call => ['hideChanges', 'opened'].includes(call[0])).slice(-2)], [[], [['opened', false], ['hideChanges']]]);
});

test('a History tab shows the chosen commit beside its parent in a diff preview at the right or at the bottom', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t); await item.commit('Change the app', { 'src/App.java': 'class App { int x; }\n' });
  const { page, texts, calls, until, menu, entry } = await open(t, item);
  const [id, parent] = item.git('log', '-1', '--format=%H %P', '--', 'src/App.java').split(' ');
  // The diff editor of Code OSS is replaced by one that tells what it was given.
  await page.evaluate(() => {
    window.previewed = { shown: [], options: [], steps: [] };
    window.host.diff = (container, changed) => ({ show: async (left, right) => { window.previewed.shown.push([left, right]); changed(); }, clear() {}, layout() {}, options: value => window.previewed.options.push(value),
      step: by => window.previewed.steps.push(by), count: () => 1, line: () => 3, find() {}, focus() {}, dispose() { window.previewed.disposed = true; } });
  });
  await page.evaluate("window.shown.showHistory({ file: 'src/App.java', id: null })");
  await until(() => window.previewed.shown.length > 0);
  // IntelliJ IDEA 2026.3: at the right, its own toolbar, the parent with the path and the commit, unified with folded fragments.
  assert.deepEqual(await page.$$eval('.rb-gitw-preview > .rb-gitw-tools button', list => list.map(node => [node.getAttribute('aria-label'), node.disabled])),
    [['Previous Difference (Shift+F7)', false], ['Next Difference (F7)', false], ['Jump to Source (F4)', false], ['Collapse Unchanged Fragments', false], ['Side-by-side viewer', false], ['Unified viewer', false], ['Settings', false]]);
  assert.deepEqual([await texts('.rb-gitw-preview .rb-lh-differences'), await texts('.rb-gitw-preview .rb-lh-title')], [['1 difference'], [`${parent.slice(0, 8)}src/App.java`, id.slice(0, 8)]]);
  const [[left, right]] = await page.evaluate('window.previewed.shown');
  assert.deepEqual([left, right], [{ state: 'text', text: 'class App {}\n', name: 'App.java' }, { state: 'text', text: 'class App { int x; }\n', name: 'App.java' }]);
  assert.deepEqual((await page.evaluate('window.previewed.options')).at(-1), { columns: 1, folded: true, ignore: 'none', words: 'words', blanks: false, numbers: true, guides: false, wrap: false });
  const width = await page.$eval('.rb-gitw-preview', node => node.offsetWidth); assert.equal(width, 390);
  // The first commit of the file has no parent side.
  await page.locator('.rb-gitw-main .rb-gitw-commit', { has: page.locator('.rb-gitw-title:text-is("First files")') }).click();
  await until(() => window.previewed.shown.length > 1);
  assert.deepEqual([(await page.evaluate('window.previewed.shown'))[1][0], await texts('.rb-gitw-preview .rb-lh-title')], [{ state: 'none', name: 'App.java' }, [item.git('log', '--format=%H', '-1', '--', 'web/index.html').slice(0, 8)]]);
  await page.locator('.rb-gitw-main .rb-gitw-commit', { has: page.locator('.rb-gitw-title:text-is("Change the app")') }).click();
  await until(() => window.previewed.shown.length > 2);
  // F7 goes to the next difference; Jump to Source opens the file at the line.
  await page.keyboard.press('F7'); await page.keyboard.press('Shift+F7');
  assert.deepEqual(await page.evaluate('window.previewed.steps'), [1, -1]);
  await page.click('.rb-gitw-preview [aria-label="Jump to Source (F4)"]');
  for (let tries = 0; tries < 40 && !calls.some(call => call[0] === 'showTextDocument'); tries++) await page.waitForTimeout(100);
  assert.deepEqual(calls.filter(call => call[0] === 'showTextDocument').map(call => [call[1].endsWith('App.java'), call[2]]), [[true, 2]]);
  // View Options: the preview goes off and on, and to the bottom.
  await page.click('.rb-gitw-main [aria-label="View Options"]');
  assert.deepEqual((await menu()).slice(-3), ['Show Details', 'Show Diff Preview', 'Diff Preview Location']);
  await entry('Show Diff Preview').click(); await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('.rb-gitw-preview'), false);
  await page.click('.rb-gitw-main [aria-label="View Options"]'); await entry('Show Diff Preview').click(); await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('.rb-gitw-preview'), true);
  await page.click('.rb-gitw-main [aria-label="View Options"]'); await entry('Diff Preview Location').hover(); await entry('Bottom').click(); await page.keyboard.press('Escape');
  assert.deepEqual(await page.$eval('.rb-gitw-history-tab', node => [node.classList.contains('rb-gitw-preview-bottom'), node.querySelector('.rb-gitw-preview').offsetHeight, node.querySelector('.rb-gitw-sash').getAttribute('aria-orientation')]), [true, 390, 'horizontal']);
  assert.deepEqual(JSON.parse(await page.evaluate('window.stored')).historyPreviewBottom, true);
});

test('Compare with Revision… and Compare with Branch or Tag… compare the file with what their popups choose', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { page, texts, calls, until } = await open(t, item);
  const diffs = () => calls.filter(call => call[0] === 'vscode.diff');
  // File Revisions (IntelliJ IDEA 2026.3: 300x300): the commits of the file, the first chosen with its message below.
  await page.evaluate("window.fileRevisions('src/App.java')");
  await until(() => document.querySelector('[aria-label="File Revisions"] .rb-gitb-message')?.value === 'First files');
  assert.deepEqual((await page.$eval('[aria-label="File Revisions"]', node => [node.offsetWidth, node.offsetHeight])), [300, 300]);
  assert.deepEqual(await texts('[aria-label="File Revisions"] .rb-gitb-title, [aria-label="File Revisions"] .rb-gitb-label'), ['File Revisions', 'Commit message']);
  assert.deepEqual(await page.$$eval('.rb-gitb-revision', list => list.map(node => [node.children[0].textContent.length, node.children[2].textContent])), [[40, 'Solo']]);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Revisions');
  const first = await page.$eval('.rb-gitb-revision', node => node.dataset.id);
  await page.keyboard.press('Enter');
  for (let tries = 0; tries < 40 && !diffs().length; tries++) await page.waitForTimeout(100);
  assert.match(diffs()[0][1], new RegExp(`App\\.java@${first}$`)); assert.equal(diffs()[0][3], 'App.java');
  assert.equal(await page.$$eval('[aria-label="File Revisions"]', list => list.length), 0, 'the popup closes');
  // Select Branch to Compare (350x400): Recent with feature/login chosen, then Local, Remote and Tags; Escape closes it.
  // No HEAD (Current Branch) row, unlike the Git window (found in the installed 0.370.0).
  await page.evaluate("window.compareBranch('src/App.java')");
  await until(() => document.querySelector('[aria-label="Select Branch to Compare"] .rb-gitw-row[aria-selected=true]'));
  assert.deepEqual(await texts('[aria-label="Select Branch to Compare"] .rb-gitw-row[aria-level="1"] .rb-gitw-text'), ['Recent', 'Local', 'Remote', 'Tags']);
  assert.equal(await page.$eval('[aria-label="Select Branch to Compare"] .rb-gitw-row[aria-selected=true]', node => node.dataset.key), 'recent|local:feature/login');
  assert.deepEqual((await page.$eval('[aria-label="Select Branch to Compare"]', node => [node.offsetWidth, node.offsetHeight])), [350, 400]);
  assert.equal(await page.$eval('[aria-label="Select Branch to Compare"] .rb-gitw-search', node => node.placeholder), 'Search for branches and tags');
  assert.equal(await page.$eval('[aria-label="Select Branch to Compare"] [aria-label=Settings]', node => node.disabled), false);
  await page.keyboard.press('Escape');
  assert.equal(await page.$$eval('[aria-label="Select Branch to Compare"]', list => list.length), 0);
  await page.evaluate("window.compareBranch('src/App.java')");
  await until(() => document.querySelector('[aria-label="Select Branch to Compare"] .rb-gitw-search') === document.activeElement);
  await page.keyboard.type('login'); await page.keyboard.press('Enter');
  for (let tries = 0; tries < 40 && diffs().length < 2; tries++) await page.waitForTimeout(100);
  assert.match(diffs()[1][1], /App\.java@feature\/login$/);
});

test('Add puts a new file in the index, and Add to .gitignore writes one line and gives the file it wrote', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { page } = await open(t, item);
  fs.writeFileSync(path.join(item.root, 'src', 'New.java'), 'class New {}\n'); fs.writeFileSync(path.join(item.root, 'src', 'Draft[1].java'), 'class Draft {}\n');
  await page.evaluate("window.shown.actions.addFile('src/New.java')");
  assert.match(item.git('status', '--porcelain', '--', 'src/New.java'), /^A {2}src\/New\.java/);
  // IntelliJ IDEA 2026.3 wrote "/src/demo/Flow3.java" at the end of .git/info/exclude; a sign a pattern reads is escaped.
  const exclude = path.join(item.root, '.git', 'info', 'exclude'), before = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
  const written = await page.evaluate("window.shown.actions.ignoreFile('src/Draft[1].java', true)");
  assert.equal(path.resolve(written), path.resolve(exclude));
  assert.equal(fs.readFileSync(exclude, 'utf8'), before + (before && !before.endsWith('\n') ? '\n' : '') + '/src/Draft\\[1\\].java\n');
  assert.equal(item.git('status', '--porcelain', '--', 'src/Draft[1].java').trim(), '', 'Git ignores the file now');
  const gitignore = await page.evaluate("window.shown.actions.ignoreFile('web/index.html', false)");
  assert.equal(fs.readFileSync(gitignore, 'utf8'), '/web/index.html\n');
  assert.equal(await page.evaluate("window.shown.actions.ignoreFile('../outside.txt', false).then(String)"), 'undefined', 'a file outside the repository is refused');
});

test('Show Current Revision tells the last commit of the file, and Rollback Changes rolls back the checked changes', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { page, texts } = await open(t, item);
  // IntelliJ IDEA 2026.3 with a changed lib/tools.jar (_local/qa-0351/observed.md): file name, a blank line, the full hash, the author,
  // the time and the subject, in the middle of the window.
  const [id, author, subject] = item.git('log', '-1', '--format=%H%n%an%n%s', '--', 'src/App.java').split('\n');
  await page.evaluate("window.currentRevision('src/App.java')");
  await page.waitForSelector('[aria-label="Current Revision"]');
  const lines = (await page.$eval('[aria-label="Current Revision"]', node => node.textContent)).split('\n');
  assert.deepEqual([lines[0], lines[1], lines[2], lines[3], lines[5]], ['App.java', '', `Current version is ${id}.`, `Modified by ${author}`, subject]);
  assert.match(lines[4], /^\d{4}-\d{2}-\d{2} \d{1,2}:\d{2} [AP]M$/);
  await page.keyboard.press('Escape');
  assert.equal(await page.$('[aria-label="Current Revision"]'), null);
  // A changed, an added and a deleted file.
  fs.writeFileSync(path.join(item.root, 'src', 'App.java'), 'class App { int changed; }\n');
  fs.writeFileSync(path.join(item.root, 'src', 'New.java'), 'class New {}\n'); item.git('add', '--', 'src/New.java');
  fs.rmSync(path.join(item.root, 'web', 'index.html'));
  const dialog = '[aria-label="Rollback Changes"]', rows = () => texts(`${dialog} .rb-gitw-row .rb-gitw-text`);
  // Rollback… of one file lists only its change.
  const only = page.evaluate("window.shown.actions.rollbackDialog('src/App.java')");
  await page.waitForSelector(dialog);
  assert.deepEqual((await rows()).filter(text => /\.(java|html)$/.test(text)), ['App.java']);
  await page.click(`${dialog} .rb-dialog-button:not(.rb-dialog-primary)`); await only;
  const every = page.evaluate('window.shown.actions.rollbackDialog()');
  await page.waitForSelector(dialog);
  assert.equal((await rows())[0], 'Changes');
  assert.deepEqual((await rows()).filter(text => /\.(java|html)$/.test(text)).sort(), ['App.java', 'New.java', 'index.html']);
  assert.equal(await page.$eval(`${dialog} .rb-gitd-rollback-count`, node => node.textContent), '1 modified, 1 added, 1 deleted');
  assert.deepEqual(await page.$$eval(`${dialog} .rb-gitw-check`, list => list.every(box => box.checked)), true, 'every row is checked');
  assert.equal(await page.$eval(`${dialog} .rb-dialog-choice input, ${dialog} input[type=checkbox]:not(.rb-gitw-check)`, box => box.disabled), false, 'an added file is checked');
  // Clearing App.java keeps its change; the added file leaves the index but stays on the disk.
  await page.click(`${dialog} .rb-gitw-row[data-key$="file:src/App.java"] .rb-gitw-check`);
  assert.equal(await page.$eval(`${dialog} .rb-gitw-row[data-key="changes"] .rb-gitw-check`, box => box.checked), false, 'Changes is no longer checked');
  await page.click(`${dialog} .rb-dialog-primary`); await every;
  await page.waitForFunction(() => !document.querySelector('[aria-label="Rollback Changes"]'));
  assert.equal(item.git('status', '--porcelain', '--untracked-files=all', '--', 'src', 'web'), 'M src/App.java\n?? src/New.java');
  assert.equal(fs.readFileSync(path.join(item.root, 'web', 'index.html'), 'utf8'), '<p>\n');
});

test('the Commit tool window commits the checked files, says what is missing, and amends the last commit', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { page, texts } = await open(t, item, { settings: { inputValidation: true, inputValidationLength: 72 } });
  fs.writeFileSync(path.join(item.root, 'src', 'App.java'), 'class App { int changed; }\n');
  fs.rmSync(path.join(item.root, 'web', 'index.html'));
  fs.writeFileSync(path.join(item.root, 'src', 'New.java'), 'class New {}\n');
  fs.mkdirSync(path.join(item.root, 'notes')); fs.writeFileSync(path.join(item.root, 'notes', 'todo.txt'), 'later\n');
  // The window in place of the Git window, its tabs in the title.
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  const rows = () => texts('.rb-gitc-page .rb-gitw-row .rb-gitw-text'), details = () => texts('.rb-gitc-page .rb-gitw-row .rb-gitw-detail');
  const checked = () => page.$$eval('.rb-gitc-page .rb-gitw-row', list => list.filter(row => row.querySelector('.rb-gitw-check')?.checked).map(row => row.dataset.key));
  const said = () => page.$eval('.rb-gitc-error', node => node.hidden ? '' : node.textContent);
  const check = key => page.$$eval('.rb-gitc-page .rb-gitw-row', (list, key) => list.find(row => row.dataset.key === key).querySelector('.rb-gitw-check').click(), key);
  await page.waitForFunction(() => document.querySelectorAll('.rb-gitc-page .rb-gitw-row').length === 4);
  // As IntelliJ IDEA 2026.3 opens it from its button (_local/qa-0351/observed.md): Changes open, Unversioned Files closed, nothing checked.
  // Without stashes the window has its name only, as IntelliJ IDEA 2026.3 shows it.
  assert.deepEqual([await texts('.rb-gitw-tabs [role=tab]'), await page.$eval('.rb-tool-header-options', node => node.parentElement.classList.contains('rb-gitc-title'))], [[], false]);
  assert.deepEqual(await page.$$eval('.rb-gitc-tools button', list => list.map(button => button.getAttribute('aria-label') + (button.disabled ? ' (off)' : ''))),
    ['Refresh', 'Rollback…', 'Show Diff', 'Shelve Silently (off)', 'View Options', 'Select Opened File in Changes View', 'Expand All', 'Collapse All']);
  assert.deepEqual([await rows(), await details()], [['Changes', 'App.java', 'index.html', 'Unversioned Files'], ['2 files', 'src', 'web', '2 files']]);
  assert.deepEqual([await checked(), await page.$eval('.rb-gitc-count', node => node.textContent), await texts('.rb-gitc-page .rb-gitc-buttons .rb-dialog-button')],
    [[], '', ['Commit', 'Commit and Push…']]);
  assert.equal(await page.$eval('.rb-gitc-message', node => node.placeholder), 'Commit Message');
  // Commit without files and message, then with a file and no message; a change of the boxes takes the line away.
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  assert.equal(await said(), 'Select files to commit and specify commit message');
  await check('file:src/App.java');
  assert.deepEqual([await said(), await page.$eval('.rb-gitc-count', node => node.textContent)], ['', '1 modified']);
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  assert.equal(await said(), 'Specify commit message');
  // Limit body line of Settings > Version Control > Commit.
  await page.fill('.rb-gitc-message', 'b'.repeat(75));
  assert.deepEqual([await said(), await page.$eval('.rb-gitc-limit', node => node.textContent)], ['', 'Line 1 is 3 characters past 72']);
  assert.deepEqual(await page.evaluate(() => [gitw.gitCommitLimits('s'.repeat(60) + '\n\n' + 'b'.repeat(80), { on: true, body: 72, subject: 50 }), gitw.gitLimitText([1, 2, 3, 4].map(line => ({ line, over: 2, limit: 72 })))]),
    [[{ line: 1, over: 10, limit: 50 }, { line: 3, over: 8, limit: 72 }], 'Line 1 is 2 characters past 72 · Line 2 is 2 characters past 72 · Line 3 is 2 characters past 72 · 1 more']);
  // Amend brings the last message into an empty editor with its author, and takes it away again.
  await page.fill('.rb-gitc-message', '');
  await page.click('#rb-gitc-amend');
  assert.deepEqual([await page.$eval('.rb-gitc-message', node => node.value), await page.$eval('.rb-gitc-author', node => node.textContent), await texts('.rb-gitc-page .rb-gitc-buttons .rb-dialog-button')],
    ['Three', 'By Solo', ['Amend Commit', 'Amend Commit and Push…']]);
  await page.click('#rb-gitc-amend');
  assert.deepEqual([await page.$eval('.rb-gitc-message', node => node.value), await texts('.rb-gitc-page .rb-gitc-buttons .rb-dialog-button')], ['', ['Commit', 'Commit and Push…']]);
  // App.java and the unversioned New.java go in; the deleted page stays out.
  await page.click('.rb-gitc-page .rb-gitw-row[data-key="unversioned"] .rb-gitw-twisty');
  await check('new:src/New.java');
  assert.equal(await page.$eval('.rb-gitc-count', node => node.textContent), '1 modified, 1 unversioned');
  await page.fill('.rb-gitc-message', 'Change the app');
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  await page.waitForFunction(() => window.notes.some(note => /committed/.test(note.title)));
  assert.deepEqual([item.git('log', '-1', '--format=%s'), item.git('show', '--name-only', '--format=', 'HEAD').split('\n').sort(), item.git('status', '--porcelain', '--untracked-files=all')],
    ['Change the app', ['src/App.java', 'src/New.java'], 'D web/index.html\n?? notes/todo.txt']);
  assert.deepEqual(await page.evaluate(() => { const { title, text, links } = window.notes.at(-1); return [title, text, links]; }), ['2 files committed', 'Change the app', ['Edit Commit Message…']]);
  await page.waitForFunction(() => [...document.querySelectorAll('.rb-gitc-page .rb-gitw-row .rb-gitw-text')].map(node => node.textContent).join() === 'Changes,index.html,Unversioned Files,todo.txt');
  // The message stays for the next commit; Clear initial commit message empties the box (docs/desktop-05810-git-settings.md).
  assert.deepEqual([await checked(), await page.$eval('.rb-gitc-message', node => node.value)], [[], 'Change the app']);
  // Commit File…, Commit Directory… and Commit…: the window checks what they name.
  await page.evaluate(() => window.committing.open({ under: 'notes' }));
  assert.deepEqual(await checked(), ['unversioned', 'new:notes/todo.txt']);
  await page.evaluate(() => window.committing.open({ only: ['web/index.html'] }));
  assert.deepEqual(await checked(), ['changes', 'file:web/index.html']);
  await page.evaluate(() => window.committing.open({ all: true, message: 'Take the page away' }));
  assert.deepEqual([await checked(), await page.$eval('.rb-gitc-message', node => node.value)], [['changes', 'file:web/index.html'], 'Take the page away']);
  // Commit and Push… commits, then opens Push.
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-button:not(.rb-dialog-primary)');
  await page.waitForSelector('.rb-gitd-push');
  assert.equal(item.git('log', '-1', '--format=%s'), 'Take the page away');
  await page.keyboard.press('Escape'); await page.waitForSelector('.rb-gitd-push', { state: 'detached' });
  // Amend Commit without files only changes the message.
  const parent = item.git('rev-parse', 'HEAD~1');
  await page.waitForFunction(() => [...document.querySelectorAll('.rb-gitc-page .rb-gitw-row .rb-gitw-text')].every(node => node.textContent !== 'index.html'));
  await page.click('#rb-gitc-amend'); await page.fill('.rb-gitc-message', 'Take the old page away');
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  await page.waitForFunction(() => window.notes.some(note => note.title === 'Commit amended' && note.text === 'Take the old page away'));
  assert.deepEqual([item.git('log', '-1', '--format=%s'), item.git('rev-parse', 'HEAD~1')], ['Take the old page away', parent]);
});

// Alt+0 and View > Tool Windows > Commit end in the focus() of the hidden tree view of the pane (_local/qa-0165-claude/orig-dg/pages-0494).
test('Alt+0 opens the Commit tool window with the focus in the changes and ticks nothing; Commit… goes to the message', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t); fs.writeFileSync(path.join(item.root, 'src', 'App.java'), 'class App { int changed; }\n'); fs.writeFileSync(path.join(item.root, 'web', 'index.html'), '<p>changed\n');
  const { page } = await open(t, item);
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options'), editor = document.body.appendChild(document.createElement('textarea'));
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown);
    const node = body.appendChild(document.createElement('div')); node.className = 'tree-explorer-viewlet-tree-view'; node.tabIndex = 0;
    const treeView = { container: body, focus() { node.focus(); } }; gitw.passTreeFocus({ getView: id => id === 'rocketbrain.gitCommit' ? { treeView } : null }, () => { window.committing.header(title, true); window.committing.attach(body); }, {});
    window.press = () => { editor.focus(); treeView.focus(); };
  });
  const focused = () => page.evaluate(() => { const active = document.activeElement; return [active.getAttribute('role') ?? active.tagName, active.getAttribute('aria-label')]; });
  const checked = () => page.$$eval('.rb-gitc-page .rb-gitw-row', list => list.filter(row => row.querySelector('.rb-gitw-check')?.checked).map(row => row.dataset.key));
  await page.evaluate(() => press()); await page.waitForFunction(() => document.querySelectorAll('.rb-gitc-page .rb-gitw-row').length === 3);
  assert.deepEqual([await focused(), await checked()], [['tree', 'Changes'], []]);
  // What was ticked by hand stays as it is.
  await page.click('.rb-gitc-page .rb-gitw-row[data-key="file:src/App.java"] .rb-gitw-check'); await page.evaluate(() => press());
  assert.deepEqual([await focused(), await checked()], [['tree', 'Changes'], ['file:src/App.java']]);
  await page.evaluate(async () => { press(); await committing.open({ all: true }); });
  assert.deepEqual([await focused(), await checked()], [['TEXTAREA', 'Commit Message'], ['changes', 'file:src/App.java', 'file:web/index.html']]);
});

test('the Commit tool window says how many files there are when it has not a row for each', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t); fs.writeFileSync(path.join(item.root, '.git', 'info', 'exclude'), '*.log\n');
  fs.mkdirSync(path.join(item.root, 'many')); for (let count = 0; count < 5003; count++) { fs.writeFileSync(path.join(item.root, 'many', `${count}.txt`), ''); if (count < 5001) fs.writeFileSync(path.join(item.root, `${count}.log`), ''); }
  const { page } = await open(t, item, { state: JSON.stringify({ commitIgnored: true }) });
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  const group = (key, part) => `.rb-gitc-page .rb-gitw-row[data-key="${key}"] .rb-gitw-${part}`, count = () => page.$eval('.rb-gitc-count', node => node.textContent); await page.waitForSelector(group('unversioned', 'detail'));
  assert.deepEqual([await page.$eval(group('unversioned', 'detail'), node => node.textContent), await page.$eval(group('ignored', 'detail'), node => node.textContent)], ['5000 of 5003 files', '5000 files, 1 more']);
  await page.click(group('unversioned', 'check')); assert.equal(await count(), '5000 of 5003 unversioned');
  await page.click(group('unversioned', 'check')); assert.equal(await count(), '');
  await page.click(group('unversioned', 'twisty')); await page.waitForSelector(group('new:many/0.txt', 'check')); await page.click(group('new:many/0.txt', 'check')); assert.equal(await count(), '1 unversioned');
});

test('the Commit tool window groups its rows, shows ignored files, and keeps its messages and options', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t);
  fs.writeFileSync(path.join(item.root, 'src', 'App.java'), 'class App { int grouped; }\n'); fs.writeFileSync(path.join(item.root, 'Root.txt'), 'root\n');
  fs.mkdirSync(path.join(item.root, 'notes')); fs.writeFileSync(path.join(item.root, 'notes', 'todo.txt'), 'later\n');
  fs.writeFileSync(path.join(item.root, '.git', 'info', 'exclude'), 'build/\n*.log\n'); fs.mkdirSync(path.join(item.root, 'build'));
  fs.writeFileSync(path.join(item.root, 'build', 'App.class'), 'x'); fs.writeFileSync(path.join(item.root, 'trace.log'), 'x');
  // A folder of ignored files that no pattern names: one row, as Git gives the folder and its files (0.376.0 showed both).
  fs.mkdirSync(path.join(item.root, 'logs')); fs.writeFileSync(path.join(item.root, 'logs', 'old.log'), 'x');
  const { page, texts, menu, entry, calls } = await open(t, item), name = path.basename(item.root);
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  const keys = () => page.$$eval('.rb-gitc-page .rb-gitw-row', list => list.map(row => row.dataset.key)), details = () => texts('.rb-gitc-page .rb-gitw-row .rb-gitw-detail');
  const marks = () => page.$$eval('.rb-tool-window-context-menu [role=menuitemcheckbox]', list => list.map(item => item.getAttribute('aria-checked')));
  await page.waitForFunction(() => document.querySelectorAll('.rb-gitc-page .rb-gitw-row').length === 3);
  // In one list the files go by name; a file at the root shows the project's name (_local/qa-0351/observed.md).
  await page.click('.rb-gitc-page .rb-gitw-row[data-key="unversioned"] .rb-gitw-twisty');
  assert.deepEqual([await keys(), await details()], [['changes', 'file:src/App.java', 'unversioned', 'new:Root.txt', 'new:notes/todo.txt'], ['1 file', 'src', '2 files', name, 'notes']]);
  // View Options: Group By and Show, rows that stay open when turned.
  await page.click('.rb-gitc-tools [aria-label="View Options"]');
  assert.deepEqual([await texts('.rb-tool-window-context-menu .rb-tool-window-context-caption'), await menu(), await marks()], [['Group By', 'Show'], ['Directory', 'Module', 'Ignored Files'], ['false', 'false', 'false']]);
  await entry('Directory').click();
  assert.deepEqual([await page.isVisible('.rb-tool-window-context-menu'), await marks()], [true, ['true', 'false', 'false']]);
  // Files at the root put the unversioned ones in a folder without a name; folders below it start closed.
  assert.deepEqual(await keys(), ['changes', 'dir:file:src/', 'file:src/App.java', 'unversioned', 'dir:new:', 'dir:new:notes/', 'new:Root.txt']);
  await entry('Module').click();
  assert.deepEqual(await keys(), ['changes', 'module:file:', 'dir:file:src/', 'file:src/App.java', 'unversioned', 'module:new:', 'dir:new:notes/', 'new:Root.txt']);
  assert.equal((await details())[1], `1 file  ${name}`);
  await entry('Ignored Files').click();
  await page.waitForFunction(() => document.querySelector('.rb-gitc-page .rb-gitw-row[data-key="ignored"]'));
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.rb-gitc-page .rb-gitw-row[data-key="ignored"] .rb-gitw-detail', node => node.textContent), '1 file, 2 directories');
  assert.equal(await page.$('.rb-gitc-page .rb-gitw-row[data-key="ignored"] .rb-gitw-check'), null, 'Ignored Files has no check box');
  // Ctrl+Alt+P and Ctrl+Alt+M in the tree turn the grouping off again; the window keeps what it was given.
  await page.click('.rb-gitc-page .rb-gitw-row[data-key="changes"] .rb-gitw-text');
  await page.keyboard.press('Control+Alt+KeyP'); await page.keyboard.press('Control+Alt+KeyM');
  await page.click('.rb-gitc-page .rb-gitw-row[data-key="ignored"] .rb-gitw-twisty');
  assert.deepEqual(await keys(), ['changes', 'file:src/App.java', 'unversioned', 'new:Root.txt', 'new:notes/todo.txt', 'ignored', 'ignored:build/', 'ignored:logs/', 'ignored:trace.log']);
  assert.deepEqual(await page.evaluate(() => { const saved = JSON.parse(window.stored); return [saved.commitDirectory, saved.commitModule, saved.commitIgnored]; }), [false, false, true]);
  assert.equal(await page.$('.rb-gitc-page .rb-gitw-row[data-key="ignored:build/"] .rb-gitw-check'), null);
  // last commit ▾ has one row, which checks Amend.
  await page.click('.rb-gitc-amend .rb-gitc-link');
  assert.deepEqual([await menu(), await marks()], [['last commit'], ['true']]);
  await entry('last commit').click();
  assert.deepEqual([await page.$eval('#rb-gitc-amend', node => node.checked), await page.$eval('.rb-gitc-message', node => node.value)], [true, 'Three']);
  await page.click('#rb-gitc-amend');
  // Show Commit Options: Author, Sign-off commit and the checks work; three have nothing behind them yet.
  assert.equal(await page.$eval('[aria-label="Commit Message History"]', node => node.disabled), true, 'no messages yet');
  await page.click('[aria-label="Show Commit Options"]');
  assert.deepEqual(await texts('.rb-gitc-options-section'), ['Git', 'Commit Checks', 'Advanced Commit Checks']);
  assert.deepEqual(await page.$$eval('.rb-gitc-options-row', list => list.map(row => `${row.querySelector('input').disabled ? '-' : ''}${row.querySelector('input').checked ? '✓' : ''}${row.querySelector('label').textContent}`)),
    ['Sign-off commit', 'Reformat code', 'Rearrange code', 'Optimize imports', 'Cleanup', '-Check malicious dependencies', '-Update copyright', '✓Analyze code', '✓Check TODO', '-Run Configuration', '✓Run advanced checks after a commit is done']);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'rb-gitc-option-sign-off-commit');
  const gear = await page.$eval('[aria-label="Show Commit Options"]', node => node.getBoundingClientRect().top), shown = await page.$eval('.rb-gitc-options', node => node.getBoundingClientRect().bottom);
  assert.ok(Math.abs(gear - shown) < 1, 'the options stand on the button');
  await page.fill('#rb-gitc-option-author', 'Ada Lane <ada@example.invalid>'); await page.click('#rb-gitc-option-sign-off-commit');
  await page.keyboard.press('Escape');
  assert.equal(await page.$('.rb-gitc-options'), null);
  await page.click('[aria-label="Show Commit Options"]');
  assert.deepEqual([await page.$eval('#rb-gitc-option-author', node => node.value), await page.$eval('#rb-gitc-option-sign-off-commit', node => node.checked)], ['Ada Lane <ada@example.invalid>', true]);
  await page.keyboard.press('Escape');
  await page.$$eval('.rb-gitc-page .rb-gitw-row', list => list.find(row => row.dataset.key === 'file:src/App.java').querySelector('.rb-gitw-check').click());
  await page.fill('.rb-gitc-message', 'Group the rows\n\nMore words');
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  await page.waitForFunction(() => window.notes.some(note => /committed/.test(note.title)));
  const [author, ...body] = item.git('log', '-1', '--format=%an <%ae>%n%B').split('\n');
  assert.deepEqual([author, body.filter(Boolean)], ['Ada Lane <ada@example.invalid>', ['Group the rows', 'More words', `Signed-off-by: ${item.git('config', 'user.name')} <${item.git('config', 'user.email')}>`]]);
  // Commit Message History stands on the message box; typing filters it and Enter puts the message back.
  await page.waitForFunction(() => !document.querySelector('[aria-label="Commit Message History"]').disabled);
  await page.click('[aria-label="Commit Message History"]');
  assert.deepEqual(await texts('.rb-gitc-history-row'), ['Group the rows']);
  const area = await page.$eval('.rb-gitc-message', node => node.getBoundingClientRect().top), stands = await page.$eval('.rb-gitc-history', node => node.getBoundingClientRect().bottom);
  assert.ok(Math.abs(area - stands) < 1, 'the history stands on the message box');
  await page.keyboard.type('zz');
  assert.deepEqual(await texts('.rb-gitc-history-row'), []);
  await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.keyboard.press('Enter');
  assert.deepEqual([await page.$('.rb-gitc-history'), await page.$eval('.rb-gitc-message', node => node.value)], [null, 'Group the rows\n\nMore words']);
  assert.deepEqual(await page.evaluate(() => JSON.parse(window.stored).commitMessages), ['Group the rows\n\nMore words']);
  // Show on Double-Click: Source opens the file in the editor.
  assert.deepEqual(await page.evaluate(() => ['diff', 'source', 'changelists'].map(name => window.committing.option(name))), [true, false, true]);
  await page.evaluate(() => window.committing.doubleClick('source'));
  await page.dblclick('.rb-gitc-page .rb-gitw-row[data-key="new:Root.txt"] .rb-gitw-text');
  for (let tries = 0; tries < 40 && !calls.some(call => call[0] === 'vscode.open'); tries++) await page.waitForTimeout(100);
  assert.equal(path.basename(calls.find(call => call[0] === 'vscode.open')[1].fsPath), 'Root.txt');
  assert.equal(await page.evaluate(() => JSON.parse(window.stored).commitSource), true);
});

test('the Stash tab of the Commit tool window is there while the repository has stashes, and applies or pops them', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { git } = item;
  fs.writeFileSync(path.join(item.root, 'src', 'App.java'), 'class App { int kept; }\n'); fs.writeFileSync(path.join(item.root, 'Loose.txt'), 'loose\n');
  git('stash', 'push', '--include-untracked', '-m', 'Keep for later');
  fs.writeFileSync(path.join(item.root, 'web', 'index.html'), '<p>second</p>\n'); git('stash', 'push', '-m', 'Second thoughts');
  const { page, texts, menu } = await open(t, item);
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  // The tabs take the place of the name; Unstash Changes… opens the Stash tab with the focus in the stashes.
  await page.waitForFunction(() => document.querySelectorAll('.rb-gitw-tabs [role=tab]').length === 2);
  assert.deepEqual([await texts('.rb-gitw-tabs [role=tab]'), await page.$eval('.rb-tool-header-options', node => node.parentElement.classList.contains('rb-gitc-title'))], [['Commit', 'Stash'], true]);
  await page.evaluate(() => window.committing.open({ stash: true }));
  assert.deepEqual([await page.$eval('.rb-gitw-tabs .rb-selected', node => node.textContent), await page.$eval('.rb-gitc-page', node => node.hidden),
    await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))], ['Stash', true, 'Stashes']);
  const files = () => texts('.rb-gitc-stash-files .rb-gitw-text');
  await page.waitForFunction(() => document.querySelectorAll('.rb-gitc-stash-files .rb-gitw-row').length === 3);
  assert.deepEqual([await texts('.rb-gitc-stash-list .rb-gitw-text'), await texts('.rb-gitc-stash-list .rb-gitw-right-text'), await files()],
    [['Second thoughts', 'Keep for later'], ['main', 'main'], ['work', 'web', 'index.html']]);
  assert.match((await texts('.rb-gitc-stash-list .rb-gitw-detail'))[0], /^\d{4}-\d\d-\d\d \d{1,2}:\d\d [AP]M$/);
  assert.deepEqual([await page.$$eval('.rb-gitc-stash-tools button', list => list.map(button => button.getAttribute('aria-label') + (button.disabled ? ' (off)' : ''))), await texts('.rb-gitc-stash-buttons .rb-dialog-button')],
    [['Show Diff', 'Group By', 'Expand All', 'Collapse All'], ['Apply', 'Pop']]);
  // The older stash took the file Git did not know along; those files are closed under a row of their own.
  await page.click('.rb-gitc-stash-list .rb-gitw-row:last-child');
  await page.waitForFunction(() => [...document.querySelectorAll('.rb-gitc-stash-files .rb-gitw-text')].map(node => node.textContent).join() === 'work,src,App.java,Untracked files on main');
  // The menu of a stash.
  await page.click('.rb-gitc-stash-list .rb-gitw-row:last-child', { button: 'right' });
  assert.deepEqual(await menu(), ['Pop', 'Apply', 'Unstash…', 'Drop', 'Clear', 'Show Diff', 'Show Diff in a New Tab']);
  await page.keyboard.press('Escape');
  // Apply keeps the stash; Pop takes it out of the list.
  const settled = async done => { for (let tries = 0; tries < 150 && !done(); tries++) await new Promise(resolve => setTimeout(resolve, 100)); };
  await page.click('.rb-gitc-stash-buttons .rb-dialog-primary');
  await settled(() => fs.existsSync(path.join(item.root, 'Loose.txt')));
  assert.deepEqual([item.git('stash', 'list', '--format=%gs'), fs.readFileSync(path.join(item.root, 'src', 'App.java'), 'utf8'), fs.readFileSync(path.join(item.root, 'Loose.txt'), 'utf8')],
    ['On main: Second thoughts\nOn main: Keep for later', 'class App { int kept; }\n', 'loose\n']);
  git('checkout', '--', 'src/App.java'); fs.rmSync(path.join(item.root, 'Loose.txt'));
  await page.click('.rb-gitc-stash-list .rb-gitw-row:first-child');
  await page.click('.rb-gitc-stash-buttons .rb-dialog-button:not(.rb-dialog-primary)');
  await page.waitForFunction(() => document.querySelectorAll('.rb-gitc-stash-list .rb-gitw-row').length === 1);
  assert.deepEqual([item.git('stash', 'list', '--format=%gs'), fs.readFileSync(path.join(item.root, 'web', 'index.html'), 'utf8')], ['On main: Keep for later', '<p>second</p>\n']);
  // Without stashes the window goes back to Commit and its name.
  git('checkout', '--', 'web/index.html'); git('stash', 'drop', '-q');
  await page.evaluate(() => window.committing.reload());
  await page.waitForFunction(() => !document.querySelector('.rb-gitw-tabs [role=tab]'));
  assert.deepEqual([await page.$eval('.rb-gitc-page', node => node.hidden), await page.$eval('.rb-gitc-stash', node => node.hidden)], [false, true]);
});

test('Shelve Changes… puts changes on a shelf of the Commit tool window, and Unshelve brings them back', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { git } = item, settings = {};
  fs.writeFileSync(path.join(item.root, 'src', 'App.java'), 'class App { int kept; }\n'); fs.writeFileSync(path.join(item.root, 'web', 'index.html'), '<p>later</p>\n');
  fs.writeFileSync(path.join(item.root, 'Loose.txt'), 'loose\n');
  const { page, texts, menu, entry, calls } = await open(t, item, { settings });
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  await page.waitForFunction(() => document.querySelectorAll('.rb-gitc-page .rb-gitw-row').length > 3);
  assert.equal(await page.$$eval('.rb-gitw-tabs [role=tab]', list => list.length), 0, 'without shelves the window has its name only');
  // Shelve Changes…: the changes Git knows, all checked, without the unversioned file; the focus is in the message.
  const shelving = page.evaluate(() => window.committing.shelve().then(id => id && window.committing.open({ shelf: id }).then(() => id)));
  await page.waitForSelector('.rb-gitd-shelve');
  const dialog = '.rb-gitd-shelve', primary = () => page.$eval('.rb-gitd .rb-dialog-primary', node => [node.textContent, node.disabled]);
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await texts(`${dialog} .rb-gitw-text`), await texts('.rb-gitd-shelve-count'), await primary(),
    await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), await page.$$eval(`${dialog} .rb-gitw-check`, list => list.every(box => box.checked))],
  [['Shelve Changes'], ['work', 'src', 'App.java', 'web', 'index.html'], ['2 modified'], ['Shelve Changes', true], 'Commit Message', true]);
  assert.deepEqual(await page.$$eval('.rb-gitd-shelve-tree .rb-gitd-tools button', list => list.map(button => button.getAttribute('aria-label') + (button.disabled ? ' (off)' : ''))),
    ['Show Diff', 'Rollback…', 'Refresh', 'Group By', 'Expand All', 'Collapse All']);
  await page.click(`${dialog} .rb-gitw-row[data-key$="file:web/index.html"] .rb-gitw-check`);
  await page.fill('.rb-gitd-shelve-message', 'Later work');
  assert.deepEqual([await texts('.rb-gitd-shelve-count'), await primary()], [['1 modified'], ['Shelve Changes', false]]);
  await page.click('.rb-gitd .rb-dialog-primary');
  const id = await shelving;
  // The checked change left the working tree; the window shows Commit and Shelf with the new shelf chosen and the focus in the shelves.
  assert.deepEqual([fs.readFileSync(path.join(item.root, 'src', 'App.java'), 'utf8'), git('status', '--porcelain')], ['class App {}\n', 'M web/index.html\n?? Loose.txt']);
  await page.waitForFunction(() => [...document.querySelectorAll('.rb-gitw-tabs [role=tab]')].filter(node => node.getClientRects().length).length === 2);
  assert.deepEqual([await texts('.rb-gitw-tabs [role=tab]'), await page.$eval('.rb-gitw-tabs .rb-selected', node => node.textContent), await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
    await texts('.rb-gitc-shelf .rb-gitw-text'), await texts('.rb-gitc-shelf .rb-gitw-detail'), await page.$eval('.rb-gitc-shelf .rb-gitw-row[aria-selected=true]', node => node.dataset.key)],
  [['Commit', 'Shelf'], 'Shelf', 'Shelves', ['Later work', 'Recently Deleted'], ['1 file, Moments ago'], `shelf:${id}`]);
  assert.deepEqual(await page.$$eval('.rb-gitc-shelf-tools button', list => list.map(button => button.getAttribute('aria-label') + (button.disabled ? ' (off)' : ''))), ['Unshelve Silently', 'View Options', 'Expand All', 'Collapse All']);
  await page.click('.rb-gitc-shelf-tools [aria-label="Expand All"]');
  assert.deepEqual([await texts('.rb-gitc-shelf .rb-gitw-text'), await texts('.rb-gitc-shelf .rb-gitw-detail')], [['Later work', 'App.java', 'Recently Deleted'], ['1 file, Moments ago', 'src']]);
  // The menu of a shelf; Show Diff puts the file of the commit beside the one kept on the shelf.
  await page.click('.rb-gitc-shelf .rb-gitw-row[aria-selected=true]', { button: 'right' });
  assert.deepEqual(await menu(), ['Unshelve…', '-Restore', 'Show Diff', 'Show Diff in a New Tab', 'Compare with Local', 'Create Patch…', 'Copy as Patch to Clipboard', 'Import Patches…', 'Rename…', 'Delete…']);
  await entry('Show Diff').click();
  await page.waitForFunction(() => true); for (let wait = 0; wait < 50 && !calls.some(call => call[0] === 'vscode.diff'); wait++) await new Promise(done => setTimeout(done, 100));
  const shown = calls.find(call => call[0] === 'vscode.diff');
  assert.deepEqual([shown[2], shown[3], shown[4]], ['rocketbrain-shelf:/src/App.java', 'Shelf: App.java', { preview: true }]);
  await page.click('.rb-gitc-shelf-tools [aria-label="View Options"]');
  assert.deepEqual(await menu(), ['Directory', 'Module', 'Already Unshelved']);
  await page.keyboard.press('Escape');
  // Ctrl+Shift+U: Unshelve Changes with the files of the shelf, the one changelist and the message of the shelf.
  await page.click('.rb-gitc-shelf .rb-gitw-row[data-key^="shelf:"]'); await page.keyboard.press('Control+Shift+U');
  await page.waitForSelector('.rb-gitd-unshelve');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await texts('.rb-gitd-unshelve .rb-gitw-text'), (await texts('.rb-gitd-unshelve .rb-gitw-detail')).at(-1),
    await page.$eval('.rb-gitd-unshelve input.rb-dialog-input, .rb-gitd-unshelve input[type=text]', node => [node.value, node.disabled]), await page.$eval('.rb-gitd-unshelve-comment', node => node.value),
    await page.$eval('.rb-gitd-unshelve-remove input', node => node.checked), await primary()],
  [['Unshelve Changes'], ['work', 'src', 'App.java'], 'Modified', ['Changes', false], 'Later work', false, ['Unshelve Changes', false]]);
  // With the files taken off the shelf, a shelf without files shows only with Already Unshelved; the box is kept in the settings.
  await page.click('.rb-gitd-unshelve-remove input'); await page.click('.rb-gitd .rb-dialog-primary');
  await page.waitForFunction(() => [...document.querySelectorAll('.rb-gitc-shelf .rb-gitw-text')].map(node => node.textContent).join() === 'Recently Deleted');
  assert.deepEqual([fs.readFileSync(path.join(item.root, 'src', 'App.java'), 'utf8'), settings.removeApplied, await page.$eval('.rb-gitc-shelf-tools [aria-label="Unshelve Silently"]', node => node.disabled)],
    ['class App { int kept; }\n', true, true]);
  await page.click('.rb-gitc-shelf-tools [aria-label="View Options"]'); await entry('Already Unshelved').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.rb-gitc-shelf .rb-gitw-text')].map(node => node.textContent).join() === 'Later work,App.java,Recently Deleted');
  assert.equal(await page.$eval('.rb-gitc-shelf .rb-gitc-shelf-applied > .rb-gitw-text', node => getComputedStyle(node).fontWeight), '600');
  // Group By stays as well; until 0.545.0 the tab lost its options as soon as it read them.
  await entry('Directory').click(); await page.waitForFunction(() => [...document.querySelectorAll('.rb-gitc-shelf .rb-gitw-text')].map(node => node.textContent).join() === 'Later work,src,App.java,Recently Deleted');
  assert.deepEqual(await page.evaluate(() => ['shelfApplied', 'shelfDirectory'].map(name => JSON.parse(window.stored)[name])), [true, true]);
});

test('Delete… of the Shelf tab keeps shelves in Recently Deleted with Undo and Restore, and Rename… works in the row', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { git } = item;
  for (const [message, files] of [['Oldest', { 'src/App.java': 'class App { int one; }\n' }], ['Pair', { 'src/App.java': 'class App { int two; }\n', 'web/index.html': '<p>pair</p>\n' }], ['Newest', { 'web/index.html': '<p>new</p>\n' }]]) {
    for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(item.root, file), text);
    await shelf.shelve(shelfGit(item.root), item.root, { files: Object.keys(files).map(file => ({ status: 'M', path: file })), message }); await new Promise(done => setTimeout(done, 5));
  }
  assert.equal(git('status', '--porcelain'), '');
  const { page, texts, menu, entry } = await open(t, item);
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.told = []; window.host.notify = (kind, text, more, links) => window.told.push({ kind, text, links });
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  await page.waitForFunction(() => document.querySelectorAll('.rb-gitw-tabs [role=tab]').length === 2); await page.evaluate(() => window.committing.open({ shelf: true }));
  const rows = () => page.$$eval('.rb-gitc-shelf .rb-gitw-row', list => list.map(row => `${'  '.repeat(row.getAttribute('aria-level') - 1)}${row.querySelector('.rb-gitw-text').textContent}${row.getAttribute('aria-selected') === 'true' ? ' *' : ''}`));
  const until = want => page.waitForFunction(want => [...document.querySelectorAll('.rb-gitc-shelf .rb-gitw-row')].map(row => row.querySelector('.rb-gitw-text').textContent).join() === want, want).catch(async () => assert.equal((await rows()).join(), want));
  const click = (name, options) => page.click(`.rb-gitc-shelf .rb-gitw-row:has-text("${name}")`, options), told = () => page.evaluate(() => window.told.splice(0).map(item => { window.undo = item.links?.[0]?.run; return [item.kind, item.text, ...(item.links ?? []).map(link => link.title)]; }));
  await until('Newest,Pair,Oldest,Recently Deleted'); assert.deepEqual(await rows(), ['Newest *', 'Pair', 'Oldest', 'Recently Deleted']);
  // Rename…: a field in the row with the whole name chosen. Escape and an empty name change nothing; rows that come meanwhile wait.
  await click('Pair'); await page.keyboard.press('F2'); await page.waitForSelector('.rb-gitw-edit');
  assert.deepEqual(await page.$eval('.rb-gitw-edit', node => [node.value, node.selectionStart, node.selectionEnd, document.activeElement === node]), ['Pair', 0, 4, true]);
  await page.keyboard.type('Other'); await page.keyboard.press('Escape'); await until('Newest,Pair,Oldest,Recently Deleted');
  await page.keyboard.press('F2'); await page.keyboard.press('Delete'); await page.keyboard.press('Enter'); await until('Newest,Pair,Oldest,Recently Deleted');
  await click('Pair', { button: 'right' }); await entry('Rename…').click(); await page.waitForSelector('.rb-gitw-edit'); await page.keyboard.type('Two files');
  await page.evaluate(() => window.committing.reload()); assert.equal(await page.$eval('.rb-gitw-edit', node => node.value), 'Two files');
  await page.keyboard.press('Enter'); await until('Newest,Two files,Oldest,Recently Deleted');
  assert.deepEqual([(await rows())[1], await page.evaluate(() => document.activeElement.getAttribute('aria-label')), await told()], ['Two files *', 'Shelves', []]);
  // Leaving the field keeps the name as well.
  await page.keyboard.press('F2'); await page.keyboard.type('Pair'); await click('Oldest'); await until('Newest,Pair,Oldest,Recently Deleted');
  // A file of a shelf goes to a deleted shelf of the same name, and the next file is chosen.
  await click('Pair'); await page.keyboard.press('ArrowRight'); await click('App.java'); await page.keyboard.press('Delete');
  await until('Newest,Pair,index.html,Oldest,Recently Deleted'); assert.deepEqual([(await rows())[2], await told()], ['  index.html *', [['info', 'One file deleted from the Shelf tab', 'Undo']]]);
  assert.deepEqual(await texts('.rb-gitc-shelf-recycled .rb-gitw-detail'), ['1 file']);
  await page.evaluate(() => window.undo()); await until('Newest,Pair,App.java,index.html,Oldest,Recently Deleted');
  // Two shelves at once, and back.
  await click('Newest'); await click('Oldest', { modifiers: ['Control'] }); await page.keyboard.press('Delete');
  await until('Pair,App.java,index.html,Recently Deleted'); assert.deepEqual([(await rows())[0], await told()], ['Pair *', [['info', '2 shelves deleted from the Shelf tab', 'Undo']]]);
  await page.evaluate(() => window.undo()); await until('Newest,Pair,App.java,index.html,Oldest,Recently Deleted');
  // A shelf, by its menu; Restore is on below Recently Deleted only and puts the shelf at the top.
  await click('Oldest', { button: 'right' }); assert.ok((await menu()).includes('-Restore')); await entry('Delete…').click();
  await until('Newest,Pair,App.java,index.html,Recently Deleted'); assert.deepEqual([(await rows())[1], await told()], ['Pair *', [['info', "Shelf 'Oldest' deleted from the Shelf tab", 'Undo']]]);
  await click('Recently Deleted'); await page.keyboard.press('ArrowRight'); await until('Newest,Pair,App.java,index.html,Recently Deleted,Oldest');
  await click('Oldest', { button: 'right' }); assert.deepEqual((await menu()).filter(name => name.startsWith('-')), []); await entry('Restore').click();
  await until('Oldest,Newest,Pair,App.java,index.html,Recently Deleted'); assert.deepEqual([(await rows())[0], await told()], ['Oldest *', []]);
  // With Recently Deleted open the shelf shows there, but it isn't chosen: one more Delete takes the next one, not this one for good.
  await page.keyboard.press('Delete'); await until('Newest,Pair,App.java,index.html,Recently Deleted,Oldest'); assert.equal((await rows())[0], 'Newest *'); await told();
  // Below Recently Deleted it is gone for good, without a word.
  await click('Oldest'); await page.keyboard.press('Delete'); await until('Newest,Pair,App.java,index.html,Recently Deleted');
  assert.deepEqual([(await rows()).at(-1), await told(), (await shelf.list(shelfGit(item.root), item.root)).map(item => item.message)], ['Recently Deleted *', [], ['Newest', 'Pair']]);
});

test('Unstash…, Drop and Clear of the Stash tab', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { git } = item, write = (file, text) => fs.writeFileSync(path.join(item.root, file), text);
  for (const [name, isStaged] of [['One'], ['Two', true], ['Three'], ['Four']]) { write('src/App.java', `class App { int ${name.toLowerCase()}; }\n`); if (isStaged) { git('add', '.'); write('web/index.html', '<p>two</p>\n'); } git('stash', 'push', '-m', name); }
  const { page, texts, menu, entry, calls } = await open(t, item);
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.told = []; window.host.notify = (kind, text, more) => window.told.push([kind, text, more]);
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  await page.waitForFunction(() => document.querySelectorAll('.rb-gitw-tabs [role=tab]').length === 2); await page.evaluate(() => window.committing.open({ stash: true }));
  const list = '.rb-gitc-stash-list .rb-gitw-row', files = '.rb-gitc-stash-files .rb-gitw-row', dialog = '.rb-gitd .rb-gitd-unstash', told = () => page.evaluate(() => window.told.splice(0));
  const rows = () => page.$$eval(list, list => list.map(row => row.querySelector('.rb-gitw-text').textContent + (row.getAttribute('aria-selected') === 'true' ? ' *' : '')));
  const until = want => page.waitForFunction(want => [...document.querySelectorAll('.rb-gitc-stash-list .rb-gitw-text')].map(node => node.textContent).join() === want, want).catch(async () => assert.equal((await rows()).join(), want));
  const click = (name, options) => page.click(`${list}:has-text("${name}")`, options), primary = () => page.$eval('.rb-gitd .rb-dialog-primary', node => node.textContent + (node.disabled ? ' (off)' : ''));
  const boxes = () => page.$$eval(`${dialog} input[type=checkbox]`, list => list.map(box => [box.checked, box.disabled]));
  await until('Four,Three,Two,One');
  // Several stashes: nothing to apply, and Delete does nothing.
  await click('Four'); await click('Three', { modifiers: ['Control'] });
  assert.deepEqual(await page.$$eval('.rb-gitc-stash-buttons button', list => list.map(button => button.disabled)), [true, true]);
  await page.keyboard.press('Delete'); assert.equal(await page.$('.rb-gitd'), null);
  await click('Three', { button: 'right' }); assert.deepEqual((await menu()).slice(0, 5), ['-Pop', '-Apply', '-Unstash…', '-Drop', 'Clear']); await page.keyboard.press('Escape');
  // Drop asks first; the next stash is chosen.
  await click('Four'); await page.keyboard.press('Delete'); await page.waitForSelector('.rb-gitd');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await texts('.rb-gitd .rb-gitd-text'), await texts('.rb-gitd .rb-dialog-actions button'), await page.evaluate(() => document.activeElement.textContent)], [['Remove Stash'], ['Take stash@{0} out of the list?\nFour'], ['Yes', 'No'], 'Yes']);
  await page.click('.rb-gitd .rb-dialog-actions button:last-child'); assert.equal((await rows()).length, 4);
  await click('Four', { button: 'right' }); await entry('Drop').click(); await page.waitForSelector('.rb-gitd'); await page.keyboard.press('Enter'); await until('Three,Two,One'); assert.deepEqual([(await rows())[0], await told()], ['Three *', []]);
  // What was staged stands closed under a row of its own; its Show Diff compares the index.
  await click('Two'); await page.waitForFunction(files => document.querySelectorAll(files).length === 6, files);
  assert.deepEqual([(await texts('.rb-gitc-stash-files .rb-gitw-text')).at(-1), (await texts('.rb-gitc-stash-files .rb-gitw-detail')).at(-1)], ['Index on main', '1 file']);
  await page.click(`${files}:last-child .rb-gitw-twisty`); await page.dblclick(`${files}:last-child`);
  for (let wait = 0; wait < 50 && !calls.some(call => call[0] === 'vscode.diff'); wait++) await new Promise(done => setTimeout(done, 100));
  const [, compared] = calls.find(call => call[0] === 'vscode.diff'), index = git('rev-parse', 'stash@{1}^2'); assert.ok([`@${git('rev-parse', 'stash@{1}')}^2`, `@${index}`].some(ref => compared.endsWith(ref)), compared);
  // Unstash…: a branch name turns the boxes off, the button says what happens, a name that exists isn't taken.
  await click('Two', { button: 'right' }); await entry('Unstash…').click(); await page.waitForSelector(dialog);
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await texts(`${dialog} .rb-gitd-label`), await texts(`${dialog} .rb-gitd-value`), await texts(`${dialog} .rb-dialog-choice-label`), await primary(), await page.evaluate(() => document.activeElement.type)],
    [['Unstash Changes in work'], ['Current branch:', 'As new branch:'], ['main'], ['Pop stash', 'Reinstate index'], 'Apply Stash', 'text']);
  await page.click(`${dialog} .rb-dialog-choice >> nth=0`); assert.equal(await primary(), 'Pop Stash');
  await page.fill(`${dialog} input[type=text]`, 'main'); assert.deepEqual([await primary(), await boxes(), await texts('.rb-gitd .rb-gitd-error')], ['Branch (off)', [[true, true], [false, true]], ['There is a branch main already']]);
  await page.fill(`${dialog} input[type=text]`, ''); assert.deepEqual([await primary(), await boxes()], ['Pop Stash', [[true, false], [false, false]]]);
  await page.click(`${dialog} .rb-dialog-choice >> nth=0`); await page.click(`${dialog} .rb-dialog-choice >> nth=1`); await page.click('.rb-gitd .rb-dialog-primary');
  await page.waitForFunction(() => window.told.length); assert.deepEqual([await told(), git('status', '--porcelain'), (await rows()).length], [[['info', 'Stash applied', 'Two']], 'M  src/App.java\n M web/index.html', 3]);
  git('reset', '-q', '--hard');
  await click('One'); await click('One', { button: 'right' }); await entry('Unstash…').click(); await page.waitForSelector(dialog); await page.fill(`${dialog} input[type=text]`, 'from-stash'); assert.equal(await primary(), 'Branch'); await page.keyboard.press('Enter');
  await until('Three,Two'); assert.deepEqual([await told(), git('branch', '--show-current'), git('status', '--porcelain'), (await rows())[1]], [[['info', 'Stash applied to from-stash', 'One']], 'from-stash', 'M src/App.java', 'Two *']);
  // Clear asks once for all of them; the window goes back to its name.
  git('reset', '-q', '--hard'); await click('Two', { button: 'right' }); await entry('Clear').click(); await page.waitForSelector('.rb-gitd');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await texts('.rb-gitd .rb-gitd-text')], [['Remove All Stashes'], ["Remove all 2 stashes? They can't be brought back."]]);
  await page.keyboard.press('Enter'); await page.waitForFunction(() => !document.querySelector('.rb-gitw-tabs [role=tab]')); assert.deepEqual([git('stash', 'list'), await told()], ['', []]);
});

test('Git > Patch: Create Patch from Local Changes writes the chosen changes, and Apply Patch puts them back or on a shelf', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { git } = item, file = path.join(path.dirname(item.root), `${path.basename(item.root)}-made.patch`);
  t.after(() => fs.rmSync(file, { force: true }));
  fs.writeFileSync(path.join(item.root, 'src', 'App.java'), 'class App { int kept; }\n'); fs.writeFileSync(path.join(item.root, 'web', 'index.html'), '<p>later</p>\n');
  // Without the question about the new file, which test/desktop-git-settings.test.js looks at.
  const { page, texts, calls } = await open(t, item, { settings: { 'rocketbrain.vcs.confirm.patch': 'nothing' } });
  await page.evaluate(() => { window.committing = gitw.createGitCommitWindow(window.host, window.shown); });
  const primary = () => page.$eval('.rb-gitd .rb-dialog-primary', node => [node.textContent, node.disabled]);
  // The Shelve Changes window as Create Patch: the message may stay empty, and OK goes on to Patch File Settings.
  const making = page.evaluate(() => window.committing.createPatch());
  await page.waitForSelector('.rb-gitd-shelve');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await page.$eval('.rb-gitd-shelve-message', node => node.value), await primary()], [['Create Patch'], '', ['Create Patch…', false]]);
  await page.click('.rb-gitd-shelve .rb-gitw-row[data-key$="file:web/index.html"] .rb-gitw-check'); await page.click('.rb-gitd .rb-dialog-primary');
  await page.waitForFunction(() => document.querySelector('.rb-gitd .rb-dialog-title')?.textContent === 'Patch File Settings');
  assert.match(await page.$eval('.rb-gitd [aria-label="File of the patch"]', node => node.value), /\\changes\.patch$/);
  await page.fill('.rb-gitd [aria-label="File of the patch"]', file); await page.click('.rb-gitd .rb-dialog-primary'); await making;
  const text = fs.readFileSync(file, 'utf8');
  assert.deepEqual([/src\/App\.java/.test(text), /index\.html/.test(text), await page.evaluate(() => window.notes.at(-1).title)], [true, false, 'Patch created']);
  // Apply Patch…: the chooser, then the files of the patch with boxes; Show Difference puts the file beside the file with the patch.
  git('checkout', '--', 'src/App.java');
  await page.evaluate(chosen => { window.host.run = async (command, options) => command === 'rocketbrain.desktop.pickPath' && options.title === 'Select Path' ? chosen : undefined; }, file);
  let applying = page.evaluate(() => window.committing.applyPatch());
  await page.waitForSelector('.rb-gitd-apply');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await page.$eval('#rb-gitd-apply-file', node => node.value), await texts('.rb-gitd-apply .rb-gitw-text'), (await texts('.rb-gitd-apply .rb-gitw-detail')).at(-1),
    await page.$$eval('.rb-gitd-apply .rb-gitd-tools button', list => list.map(button => button.getAttribute('aria-label') + (button.disabled ? ' (off)' : ''))),
    await page.$$eval('.rb-gitd .rb-dialog-actions button', list => list.map(button => button.textContent))],
  [['Apply Patch'], file, ['work', 'src', 'App.java'], 'Modified', ['Show Difference', 'Change Directory Paths', 'Refresh', 'Group By', 'Expand All', 'Collapse All'], ['?', 'OK', 'Import to Shelf', 'Cancel']]);
  await page.click('.rb-gitd-apply [aria-label="Show Difference"]');
  for (let wait = 0; wait < 50 && !calls.some(call => call[0] === 'vscode.diff'); wait++) await new Promise(done => setTimeout(done, 100));
  const shown = calls.find(call => call[0] === 'vscode.diff');
  assert.deepEqual([shown[2].replace(/\?.*$/, ''), shown[3]], ['rocketbrain-patched:/src/App.java', 'Apply Patch: App.java']);
  await page.click('.rb-gitd .rb-dialog-primary'); await applying;
  assert.deepEqual([fs.readFileSync(path.join(item.root, 'src', 'App.java'), 'utf8'), git('status', '--porcelain')], ['class App { int kept; }\n', 'M src/App.java\n M web/index.html']);
  // Import to Shelf: a shelf named by the comment, and the working tree as it was.
  git('checkout', '--', 'src/App.java');
  applying = page.evaluate(() => window.committing.applyPatch());
  await page.waitForSelector('.rb-gitd-apply'); await page.fill('.rb-gitd-unshelve-comment', 'From a patch'); await page.click('.rb-gitd-apply-shelf');
  const id = await applying, shelves = await page.evaluate(() => window.gitRequest({ op: 'shelves', key: window.shown.repo().key }).then(answer => answer.value));
  assert.deepEqual([typeof id, shelves.map(one => one.message), git('status', '--porcelain')], ['string', ['From a patch'], 'M web/index.html']);
  // From the row of a patch file in the Project view: that file, without the chooser (docs/desktop-03940-apply-patch-file.md).
  await page.evaluate(() => { window.picked = 0; window.host.run = async command => { if (command === 'rocketbrain.desktop.pickPath') window.picked++; }; });
  applying = page.evaluate(chosen => window.committing.applyPatch(chosen), file);
  await page.waitForSelector('.rb-gitd-apply');
  assert.deepEqual([await page.$eval('#rb-gitd-apply-file', node => node.value), await texts('.rb-gitd-apply .rb-gitw-text'), await page.evaluate(() => window.picked)], [file, ['work', 'src', 'App.java'], 0]);
  await page.locator('.rb-gitd .rb-dialog-actions button', { hasText: 'Cancel' }).click(); await applying;
  assert.equal(git('status', '--porcelain'), 'M web/index.html');
});

test('Git > Worktrees… opens the Worktrees tab with the current worktree chosen; the others can be locked and deleted', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), base = path.basename(item.root), side = path.join(path.dirname(item.root), `${base}-side`);
  t.after(() => fs.rmSync(side, { recursive: true, force: true }));
  item.git('worktree', 'add', '-q', '-b', 'side', side, 'main');
  const { page, texts, menu, entry, until, calls } = await open(t, item);
  const bar = () => page.$$eval('.rb-gitw-worktrees > .rb-gitw-side > button', list => list.map(node => `${node.disabled ? '-' : ''}${node.title}`));
  // The main worktree comes first.
  const row = name => page.locator('.rb-gitw-worktree').nth(name === base ? 0 : 1);
  await page.evaluate('window.shown.worktrees()');
  await until(() => document.querySelectorAll('.rb-gitw-worktree').length === 2);
  assert.deepEqual(await texts('.rb-gitw-tabs [role=tab]'), ['Log', 'Console', 'Worktrees']);
  assert.deepEqual([await texts('.rb-gitw-worktree .rb-gitw-text'), await texts('.rb-gitw-worktree .rb-gitw-detail'), await texts('.rb-gitw-worktree[aria-selected=true] .rb-gitw-text')], [[base, `${base}-side`], ['main', 'side'], [base]]);
  assert.deepEqual(await page.$$eval('.rb-gitw-worktree .rb-gitw-icon', list => list.map(node => node.classList.contains('codicon-check'))), [true, false]);
  // The current worktree can be neither opened, locked nor deleted.
  assert.deepEqual(await bar(), ['New Worktree…', 'Refresh', '-Delete…', '-Prune', '-Help']);
  await row(base).click({ button: 'right' });
  assert.deepEqual(await menu(), ['-Open Worktree', '-Lock', '-Delete…']);
  await page.keyboard.press('Escape');
  // Another one: Open Worktree opens its folder, Lock locks it, and Delete… asks before it removes the folder.
  await row(`${base}-side`).click(); assert.deepEqual(await bar(), ['New Worktree…', 'Refresh', 'Delete…', '-Prune', '-Help']);
  await row(`${base}-side`).click({ button: 'right' }); assert.deepEqual(await menu(), ['Open Worktree', 'Lock', 'Delete…']);
  await entry('Open Worktree').click(); assert.deepEqual(calls.filter(call => call[0] === 'openFolder').map(call => path.resolve(call[1])), [path.resolve(side)]);
  await row(`${base}-side`).click({ button: 'right' }); await entry('Lock').click();
  await until(() => document.querySelector('.rb-gitw-worktree.rb-gitw-locked'));
  assert.match(item.git('worktree', 'list', '--porcelain'), /locked/);
  await row(`${base}-side`).click({ button: 'right' }); assert.deepEqual(await menu(), ['Open Worktree', 'Unlock', 'Delete…']);
  await entry('Unlock').click(); await until(() => !document.querySelector('.rb-gitw-worktree.rb-gitw-locked'));
  await row(`${base}-side`).click(); await page.keyboard.press('Delete');
  await until(() => document.querySelector('.rb-gitd .rb-dialog-title')?.textContent === 'Delete Worktree');
  assert.deepEqual(await texts('.rb-gitd .rb-dialog-button'), ['Delete', 'Cancel']);
  await page.click('.rb-gitd .rb-dialog-primary');
  await until(() => document.querySelectorAll('.rb-gitw-worktree').length === 1);
  assert.equal(fs.existsSync(side), false);
  assert.deepEqual(await bar(), ['New Worktree…', 'Refresh', '-Delete…', '-Prune', '-Help']);
});

test('Pull… of a repository without remotes shows None and waits for a branch', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await repository(t); await item.commit('First files', { 'a.txt': 'a\n' });
  const { page, texts } = await open(t, item);
  await page.evaluate('void window.shown.actions.pullDialog()'); await page.waitForSelector('.rb-gitd-run');
  assert.deepEqual([await texts('.rb-gitd .rb-dialog-title'), await page.$eval('.rb-gitd-run-remote', node => [node.value, node.selectedOptions[0].textContent, node.classList.contains('rb-gitd-run-none')]),
    await page.$eval('.rb-gitd-run-branch', node => [node.value, node.placeholder]), await page.$eval('.rb-gitd .rb-dialog-primary', node => node.disabled)],
  [['Pull to main'], ['', 'None', true], ['', 'Specify branch'], true]);
  await page.keyboard.press('Escape'); await page.waitForSelector('.rb-gitd-run', { state: 'detached' });
});

test('the Branches popup of the title bar lists actions and branches and opens their menus', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { git } = item, { page, texts, menu, entry, noted } = await open(t, item), rows = () => texts('.rb-gitb .rb-gitw-text'), show = () => page.evaluate('window.branchesPopup().then(() => 0)');
  await show();
  assert.deepEqual(await rows(), ['Update Project…', 'Commit…', 'Push…', 'New Branch…', 'New Worktree…', 'Checkout Tag or Revision…', 'Recent', 'main', 'feature', 'login', 'Local', 'Remote', 'Tags']);
  assert.deepEqual([await page.$eval('.rb-gitb', node => node.offsetWidth), (await texts('.rb-gitb .rb-gitw-right-text')).slice(0, 5)], [375, ['Ctrl+T', 'Ctrl+K', 'Ctrl+Shift+K', 'Ctrl+Alt+N', 'origin/main']]);
  await page.keyboard.type('log');
  assert.deepEqual(await rows(), ['Local', 'feature', 'login']);
  await page.keyboard.press('Enter');
  assert.equal((await menu())[0], 'Checkout');
  await entry('Checkout').click(); await noted('Checked out feature/login');
  assert.deepEqual([git('branch', '--show-current'), await page.$$eval('.rb-gitb', list => list.length)], ['feature/login', 0]);
  await show(); await page.click('.rb-gitb [aria-label="Settings"]');
  assert.deepEqual(await menu(), ['Show Actions in Search Results', 'Group by Directory', 'Show Recent Branches', 'Show Tags', 'Restore Popup Size']);
  await entry('Show Tags').click();
  assert.deepEqual([(await rows()).includes('Tags'), JSON.parse(await page.evaluate('window.stored')).popupTags], [false, false]);
  await page.click('.rb-gitb [aria-label="Search for branches and actions"]'); await page.keyboard.press('Escape');
  assert.equal(await page.$$eval('.rb-gitb', list => list.length), 0);
});

// From the status bar's Git Branch widget there is no room below, so the popup is pushed up into the window (docs/desktop-04330-git-branch-widget.md).
test('the Branches popup opened from the bottom of the window stays inside it', { skip: runtime.skip, timeout: 420000 }, async t => {
  const item = await project(t), { page, texts } = await open(t, item);
  await page.evaluate(`(() => { const widget = document.createElement('button'); widget.className = 'bottom-widget'; widget.textContent = 'main';
    Object.assign(widget.style, { position: 'fixed', left: '900px', bottom: '0', height: '24px' }); document.body.append(widget);
    return window.branchesPopup(widget).then(() => 0); })()`);
  assert.deepEqual((await texts('.rb-gitb .rb-gitw-text')).slice(0, 3), ['Update Project…', 'Commit…', 'Push…']);
  const [box, widget, height] = await page.evaluate(`[document.querySelector('.rb-gitb').getBoundingClientRect().toJSON(),
    document.querySelector('.bottom-widget').getBoundingClientRect().toJSON(), innerHeight]`);
  assert.ok(box.bottom <= height - 8 + 0.5 && box.top >= 8, 'inside the window');
  assert.ok(box.top < widget.top, 'above the widget');
  assert.equal(Math.round(box.left), Math.round(Math.min(widget.left, await page.evaluate('innerWidth') - box.width - 8)));
  // A group opened afterwards makes it taller, and it stays inside (installed 0.436.0).
  await page.evaluate(`[...document.querySelectorAll('.rb-gitb .rb-gitw-row')].find(row => row.querySelector('.rb-gitw-text')?.textContent === 'Local').querySelector('.rb-gitw-text').click()`);
  await page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const grown = await page.evaluate(`document.querySelector('.rb-gitb').getBoundingClientRect().toJSON()`);
  assert.ok(grown.height > box.height, 'Local opened');
  assert.ok(grown.bottom <= height - 8 + 0.5 && grown.top >= 8, 'still inside the window');
  await page.keyboard.press('Escape');
  assert.equal(await page.$$eval('.rb-gitb', list => list.length), 0);
});

test('a project without Git or without trust says so', { skip: runtime.skip, timeout: 60000 }, async t => {
  const { folder } = await repository(t), plain = path.join(folder, 'plain'); fs.mkdirSync(plain);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), { vscode, extension } = await openGitWindow(page, { root: plain }); t.after(() => extension.dispose());
  await page.waitForSelector('text=This project has no Git repository.');
  vscode.workspace.isTrusted = false;
  await page.evaluate('window.shown.reload()'); await page.waitForSelector('text=Trust the project to use Git.');
});
