'use strict';

// The checks around a commit (Show Commit Options; docs/desktop-04990-git-and-execute.md): what runs when, what stops the commit, and that
// what is typed is saved before Git works with the files. The inspections themselves are in inspect-code.test.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { fakeVscode, openGitWindow } = require('./helpers/git-window-page');
const { changedLines, createCommitChecks, foundInWords } = require('../src/vcs/commit-checks-vscode');
const { registerGitWindow, REQUEST } = require('../src/vcs/git-window-vscode');
const { git } = require('../src/vcs/git-log-data');

const runtime = browserRuntime(), WORK = 'rocketbrain.java.inspections.commit';

test('the changed lines are read from Git, and what was found is said in words', () => {
  const diff = ['diff --git a/old name.txt b/new name.txt', '--- a/old name.txt\t', '+++ b/new name.txt\t', '@@ -1 +1,2 @@ head', '--- not a file', '+++ b/neither', '+@@ -9 +9 @@', '@@ -5,2 +6,0 @@', '-gone', '-gone', '@@ -9,0 +8 @@', '+last', '\\ No newline at end of file',
    'diff --git a/gone.txt b/gone.txt', '--- a/gone.txt', '+++ /dev/null', '@@ -1 +0,0 @@', '-x', 'diff --git a/fresh.txt b/fresh.txt', '--- /dev/null', '+++ b/fresh.txt', '@@ -0,0 +1,3 @@', '+1', '+2', '+3', ''].join('\n');
  assert.deepEqual([...changedLines(diff)], [['new name.txt', [[1, 2], [8, 8]]], ['fresh.txt', [[1, 3]]]]);
  assert.equal(foundInWords({ counts: { ERROR: 1, WARNING: 2, TODO: 1 }, files: ['a/B.java', 'a/C.java'] }), '1 error, 2 warnings and 1 TODO in 2 files');
  assert.equal(foundInWords({ counts: { TODO: 2 }, files: ['a/B.java'] }), '2 TODOs in B.java');
});

const setUp = (root, settings = {}, answer = () => ({ counts: {} })) => {
  const vscode = fakeVscode(root, [], settings), asked = [];
  vscode.commands.registerCommand(WORK, request => { asked.push(request); return answer(request); });
  return { vscode, asked, checks: createCommitChecks(vscode, { git, isJava: () => true, isDisposed: () => false }) };
};

test('the checks run after the commit, and before it for a push or when the user wants them there', async t => {
  const repo = await repository(t); await repo.commit('Start', { 'a.java': 'one\ntwo\nthree\n', '한글 b.txt': 'x\n' });
  const settings = {}, report = { id: 'r1', counts: { WARNING: 1 }, files: [path.join(repo.root, 'a.java')] }, { asked, checks } = setUp(repo.root, settings, request => request.do === 'check' ? report : undefined);
  fs.writeFileSync(path.join(repo.root, 'a.java'), 'one\n2\nthree\nfour\n'); fs.writeFileSync(path.join(repo.root, '한글 b.txt'), 'y\n'); fs.writeFileSync(path.join(repo.root, 'c.txt'), 'new\n');
  const paths = ['a.java', '한글 b.txt', 'c.txt', 'gone.txt'], at = name => path.join(repo.root, name);
  assert.deepEqual(await checks.before(repo.root, { paths }), {}); assert.equal(asked.length, 0);
  assert.deepEqual(await checks.before(repo.root, { paths, push: true }), { id: 'r1', text: '1 warning in a.java' });
  assert.deepEqual(asked.pop(), { do: 'check', files: ['a.java', '한글 b.txt', 'c.txt'].map(at), lines: { [at('a.java')]: [[2, 2], [4, 4]], [at('한글 b.txt')]: [[1, 1]] }, analyze: true, profile: undefined, todo: { filter: '' }, title: 'the files to commit', isBehind: undefined });
  Object.assign(settings, { afterCommit: false, analyzeProfile: 'ide:Mine', todo: false }); assert.equal((await checks.before(repo.root, { paths })).id, 'r1'); const early = asked.pop(); assert.deepEqual([early.profile, early.todo], ['ide:Mine', undefined]);
  assert.deepEqual(await checks.after(repo.root, { paths, id: 'HEAD' }), {}); assert.equal(asked.length, 0, 'what was checked before is not checked again');
  Object.assign(settings, { analyze: false }); assert.deepEqual(await checks.before(repo.root, { paths }), {}); assert.equal(asked.length, 0);
  // After a commit: the lines of that commit, also when the files were changed again since.
  Object.assign(settings, { afterCommit: true, analyze: true, todo: true, analyzeProfile: '' });
  const id = await repo.commit('Next', { 'a.java': 'one\n2\nthree\nfour\n', 'c.txt': 'new\n' }), commit = typeof id === 'string' ? id : (await git(repo.root, ['rev-parse', 'HEAD'])).trim(); fs.writeFileSync(at('a.java'), 'zero\none\n2\nthree\nfour\n');
  assert.deepEqual(await checks.after(repo.root, { paths: ['a.java', 'c.txt'], id: commit }), { id: 'r1', text: '1 warning in a.java' });
  assert.deepEqual(await checks.after(repo.root, { paths: ['a.java'], id: commit, push: true }), {}); const [after] = asked; assert.equal(asked.length, 1);
  assert.deepEqual([after.isBehind, after.title, after.lines], [true, `commit ${commit.slice(0, 8)}`, { [at('a.java')]: [[2, 2], [4, 4]], [at('c.txt')]: [[1, 1]] }]);
});

test('a check that is stopped stops the commit, and one that cannot run is told', async t => {
  const repo = await repository(t); await repo.commit('Start', { 'a.java': 'one\n' }); fs.writeFileSync(path.join(repo.root, 'a.java'), 'two\n');
  let answer = { isStopped: true }; const settings = { afterCommit: false }, { asked, checks } = setUp(repo.root, settings, request => { if (answer instanceof Error) throw answer; return request.do === 'clean' ? answer.clean : answer; });
  assert.deepEqual(await checks.before(repo.root, { paths: ['a.java'] }), { isStopped: true });
  answer = Error('Trust this project before inspecting its code.'); assert.deepEqual(await checks.before(repo.root, { paths: ['a.java'] }), { text: 'Trust this project before inspecting its code.' });
  Object.assign(settings, { cleanup: true, cleanupProfile: 'project:Ours' }); assert.deepEqual(await checks.before(repo.root, { paths: ['a.java'] }), { text: answer.message }); assert.deepEqual(asked.pop(), { do: 'clean', files: [path.join(repo.root, 'a.java')], profile: 'project:Ours' });
  answer = { counts: {} }; assert.deepEqual(await checks.before(repo.root, { paths: ['a.java'] }), { isStopped: true }, 'a cleanup that was stopped'); answer = { counts: {}, clean: 0 }; assert.deepEqual(await checks.before(repo.root, { paths: ['a.java'] }), {});
});

test('an option goes where it is kept, and only the known ones', async t => {
  const repo = await repository(t), written = [], { vscode, checks } = setUp(repo.root);
  vscode.workspace.getConfiguration = section => ({ get: () => undefined, inspect: name => name === 'todo' ? { workspaceValue: true } : {}, update: async (...values) => { written.push([section, ...values]); } });
  await checks.set({ name: 'reformat', value: true }); await checks.set({ name: 'todo', value: false }); await assert.rejects(checks.set({ name: 'reformat', value: 'yes' }), /no option/u); await assert.rejects(checks.set({ name: 'severity', value: {} }), /no option/u);
  assert.deepEqual(written, [['rocketbrain.vcs.commit', 'reformat', true, 1], ['rocketbrain.vcs.commit', 'todo', false, 2]]);
});

test('what is typed is saved before a commit, and a file that cannot be saved stops it', async t => {
  const repo = await repository(t); await repo.commit('Start', { 'a.txt': 'one\n', 'b.txt': 'one\n' }); fs.writeFileSync(path.join(repo.root, 'a.txt'), 'two\n');
  const vscode = fakeVscode(repo.root, []), document = (name, text, canSave) => ({ isDirty: true, uri: { scheme: 'file', fsPath: path.join(repo.root, name) }, save() { if (canSave()) { fs.writeFileSync(this.uri.fsPath, text); this.isDirty = false; } } });
  let isLocked = true, saves = 0; const documents = [document('a.txt', 'typed\n', () => !isLocked), document('b.txt', 'typed\n', () => false)];
  Object.assign(vscode.workspace, { textDocuments: documents, saveAll: async untitled => { saves++; assert.equal(untitled, false); for (const item of documents) if (item.isDirty) item.save(); return true; } });
  const window = registerGitWindow({ workspaceState: { get: () => undefined, update: async () => {} } }, vscode, { getMode: () => 'intellij', gitApi: async () => ({ repositories: [], onDidOpenRepository: () => ({ dispose() {} }), onDidCloseRepository: () => ({ dispose() {} }) }) }); t.after(() => window?.dispose?.());
  const ask = (op, details = {}) => vscode.commands.executeCommand(REQUEST, { op, ...details }), { value } = await ask('open'), { key } = value.repositories[0], args = { paths: ['a.txt'], message: 'Typed' };
  assert.match((await ask('action', { key, name: 'commitFiles', args })).error, /a\.txt has text that could not be saved/u);
  isLocked = false; const made = await ask('action', { key, name: 'commitFiles', args }); assert.equal(made.error, undefined); assert.equal(await git(repo.root, ['show', 'HEAD:a.txt']), 'typed\n');
  saves = 0; await ask('changes', { key }); assert.equal(saves, 0, 'reading the changes saves nothing'); documents[0].isDirty = true; await ask('commitBefore', { key, paths: ['a.txt'] }); assert.equal(saves, 1);
});

test('the window waits with a commit that something was found for, and shows its options', { skip: runtime.skip, timeout: 240000 }, async t => {
  const repo = await repository(t); await repo.commit('Start', { 'a.txt': 'a\n', 'b.txt': 'b\n' }); for (const name of ['a.txt', 'b.txt']) fs.writeFileSync(path.join(repo.root, name), 'c\n');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); } t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); const settings = {}, asked = [];
  const { vscode } = await openGitWindow(page, { root: repo.root, settings }); await page.waitForFunction(() => window.shown.repo());
  const profiles = { current: 'project:Default', list: [{ key: 'project:Default', name: 'Project Default' }, { key: 'ide:Strict', name: 'Strict' }] };
  vscode.commands.registerCommand(WORK, request => { asked.push(request); return request.do === 'profiles' ? profiles : request.do === 'check' ? { id: 'r7', counts: { TODO: 1 }, files: request.files } : undefined; });
  await page.evaluate(async () => { const body = document.querySelector('.pane-body'); for (const child of [...body.children]) child.remove(); window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.attach(body); await window.committing.reload(); });
  const head = async () => (await git(repo.root, ['log', '-1', '--format=%s'])).trim(), notes = () => page.evaluate(() => window.notes.map(note => [note.kind, note.title, note.text, note.links])), link = title => page.evaluate(title => window.noteLinks.find(item => item.title === title).run(), title);
  const tick = name => page.locator('.rb-gitw-row, [role=treeitem]').filter({ hasText: name }).last().locator('input[type=checkbox]').click(), clear = () => page.evaluate(() => { window.notes = []; });

  // A question that came up while the window was opening keeps the keyboard.
  assert.deepEqual(await page.evaluate(async () => { const ask = document.createElement('div'), ok = document.createElement('button'); ask.setAttribute('aria-modal', 'true'); ask.append(ok); document.body.append(ask); ok.focus(); await window.committing.open({}); const kept = document.activeElement === ok; ask.remove(); await window.committing.open({}); return [kept, document.activeElement.className]; }), [true, 'rb-gitc-message']);

  // The options: what is on, a choice behind a link, and the popup that stays while its list is open.
  await page.click('[aria-label="Show Commit Options"]'); const label = id => page.$eval(`label[for="rb-gitc-option-${id}"]`, node => node.textContent), box = id => page.$eval(`#rb-gitc-option-${id}`, node => [node.checked, node.disabled]);
  assert.deepEqual([await box('reformat-code'), await box('analyze-code'), await box('update-copyright'), await box('run-advanced-checks-after-a-commit-is-done')], [[false, false], [true, false], [false, true], [true, false]]);
  await page.click('#rb-gitc-option-reformat-code'); await page.waitForTimeout(100); assert.equal(settings.reformat, true); await page.click('#rb-gitc-option-reformat-code'); await page.waitForTimeout(100); assert.equal(settings.reformat, false);
  const choose = async (id, title) => { await page.click(`.rb-gitc-options-row:has(#rb-gitc-option-${id}) .rb-gitc-link`); const row = page.locator('.rb-tool-window-context-menu [role^=menuitem]').filter({ hasText: title }); await row.waitFor(); await row.click(); };
  await choose('analyze-code', 'Strict'); await page.waitForFunction(() => document.querySelector('label[for="rb-gitc-option-analyze-code"]').textContent !== 'Analyze code'); assert.deepEqual([await label('analyze-code'), settings.analyzeProfile], ["Analyze code with 'Strict' profile", 'ide:Strict']);
  await choose('analyze-code', 'Project Default'); await page.waitForFunction(() => document.querySelector('label[for="rb-gitc-option-analyze-code"]').textContent === 'Analyze code'); assert.equal(settings.analyzeProfile, '');
  await page.click('#rb-gitc-option-run-advanced-checks-after-a-commit-is-done'); await page.waitForTimeout(100); assert.equal(settings.afterCommit, false); await page.focus('#rb-gitc-option-sign-off-commit'); await page.keyboard.press('Escape'); assert.equal(await page.$('.rb-gitc-options'), null);

  // Before the commit: it waits, the results can be seen, and Commit Anyway makes it once.
  await tick('a.txt'); await page.fill('.rb-gitc-message', 'First'); await page.click('.rb-dialog-primary:text-is("Commit")'); await page.waitForFunction(() => window.notes.length === 1);
  assert.deepEqual(await notes(), [['warning', 'Commit checks failed', '1 TODO in a.txt', ['Commit Anyway', 'Show details']]]); assert.equal(await head(), 'Start'); assert.equal(await page.$eval('.rb-gitc-message', node => node.value), 'First');
  asked.length = 0; await link('Show details'); await page.waitForTimeout(200); assert.deepEqual(asked, [{ do: 'show', id: 'r7' }]); await clear(); asked.length = 0;
  await link('Commit Anyway'); await page.waitForFunction(() => window.notes.length === 1); assert.equal(await head(), 'First'); assert.deepEqual(asked, [], 'it is not checked again');
  // After the commit: it is made, and what was found comes later.
  settings.afterCommit = true; await clear(); await tick('b.txt'); await page.fill('.rb-gitc-message', 'Second'); await page.click('.rb-dialog-primary:text-is("Commit")'); await page.waitForFunction(() => window.notes.length === 2);
  assert.equal(await head(), 'Second'); assert.deepEqual((await notes())[1], ['warning', 'Commit contains problems', '1 TODO in b.txt', ['Show details', 'Ignore']]); assert.equal(asked[0].isBehind, true);
  await link('Ignore'); await page.waitForTimeout(200); assert.deepEqual(asked.at(-1), { do: 'drop', id: 'r7' }); assert.deepEqual(errors, []);
});
