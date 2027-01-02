'use strict';

// The Conflicts dialog and the merge window of Git in a browser, over a repository whose merge stopped at conflicts
// (desktop/workbench/rocketbrainGitConflicts.ts, rocketbrainGitMerge.ts; docs/desktop-03820-git-conflicts.md, docs/desktop-05890-merge-window.md).
// The three editors are text boxes here; test/desktop-git-merge-window.test.js has the real ones.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');

const runtime = browserRuntime();
const module_ = { exports: {} };
new Function('module', 'exports', buildSync({ stdin: { contents: "export * from './rocketbrainGitMerge'; export * from './rocketbrainGitConflicts';", resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' },
  bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);
const { gitMergeCount, gitMergeMapLine, gitMergeKind, gitConflictNames } = module_.exports;

test('the merge window counts what is left, names the sides and keeps the lines of the three editors together', () => {
  assert.deepEqual([gitMergeCount(0, 1), gitMergeCount(2, 0), gitMergeCount(1, 3), gitMergeCount(0, 0)], ['No changes, 1 conflict', '2 changes, no conflicts', '1 change, 3 conflicts', 'All conflicts resolved']);
  const chunk = (base, ours, theirs, kind = 'ours') => ({ kind, base, ours, theirs, text: { base: '', ours: '', theirs: '' } });
  assert.deepEqual([gitMergeKind(chunk([2, 2], [2, 4], [2, 2]), 'ours'), gitMergeKind(chunk([2, 3], [2, 2], [2, 3]), 'ours'), gitMergeKind(chunk([2, 3], [2, 3], [2, 3]), 'ours'), gitMergeKind(chunk([2, 3], [2, 3], [2, 4], 'conflict'), 'theirs')],
    ['inserted', 'deleted', 'modified', 'conflict']);
  // Two lines added on one side after line 2: the lines after them stand two lower.
  const anchors = [[2, 2], [4, 2]];
  assert.deepEqual([0, 1, 5, 9].map(line => gitMergeMapLine(anchors, line)), [0, 1, 3, 7]);
  assert.deepEqual(gitConflictNames({ during: 'merge', ours: 'main', theirs: { kind: 'branch', name: 'long' } }), { ours: 'Yours (main)', theirs: 'Theirs (long)', line: { what: 'branch', from: 'long', into: 'main' } });
  assert.deepEqual(gitConflictNames({ during: 'rebase', ours: null, theirs: null }), { ours: 'Yours', theirs: 'Theirs' });
});

// main and long change Dates.java on the same line and on lines of their own (a line between keeps them apart, as lines next to
// each other meet), change different words of words.txt and one of
// them deletes Gone.java.
async function conflicted(t) {
  const repo = await repository(t);
  await repo.commit('Start', { 'src/Dates.java': 'class Dates {\n  int first = 1;\n  int second = 2;\n  int fifth = 5;\n  int sixth = 6;\n}\n', 'src/Gone.java': 'class Gone {}\n', 'words.txt': 'one two three\n' });
  repo.git('checkout', '-q', '-b', 'long');
  await repo.commit('Long', { 'src/Dates.java': 'class Dates {\n  int first = 1;\n  int second = 2;\n  int fifth = 50;\n  int sixth = 6;\n  int tenth = 10;\n}\n', 'src/Gone.java': 'class Gone { int kept; }\n', 'words.txt': 'one two THREE\n' });
  repo.git('checkout', '-q', 'main');
  await repo.commit('Main', { 'src/Dates.java': 'class Dates {\n  int first = 11;\n  int second = 2;\n  int fifth = 55;\n  int sixth = 6;\n}\n', 'src/Gone.java': null, 'words.txt': 'ONE two three\n' });
  try { repo.git('merge', '-q', 'long'); } catch { /* The merge stops at the conflicts. */ }
  return repo;
}

test('Conflicts lists the files of the merge, takes sides, resolves simple conflicts and opens the merge window, which saves the result', { skip: runtime.skip, timeout: 420000 }, async t => {
  const repo = await conflicted(t);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); }
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: repo.root }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  // One look at the page: $$eval finds the nodes first and reads them in a second step, when the window may have drawn new ones.
  const texts = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(node => node.textContent.trim()), selector);
  const until = (run, argument) => page.waitForFunction(run, argument, { timeout: 60000 });
  // The merge window gets plain text boxes in place of the editors of the workbench.
  await page.evaluate(() => {
    const lines = text => text.split(/(?<=\n)/).filter(Boolean);
    const view = containers => {
      const areas = {}, tracked = new Map(), changes = [];
      for (const side of ['ours', 'result', 'theirs']) { areas[side] = document.createElement('textarea'); areas[side].className = `merge-${side}`; containers[side].append(areas[side]); }
      let count = 0;
      return {
        show({ ours, result, theirs }) { tracked.clear(); areas.ours.value = ours; areas.result.value = result; areas.theirs.value = theirs; },
        result: () => areas.result.value, address: () => undefined, count: side => lines(areas[side].value).length, selection: () => '',
        track(range) { const key = String(++count); tracked.set(key, [...range]); return key; },
        lines: key => tracked.get(key), move(key, range) { tracked.set(key, [...range]); }, text: key => lines(areas.result.value).slice(...tracked.get(key)).join(''),
        apply(list, undone, redone) {
          const before = areas.result.value, all = lines(before), places = list.map(({ id, text }) => ({ lines: tracked.get(id), text })).sort((a, b) => b.lines[0] - a.lines[0]);
          for (const { lines: [from, to], text } of places) all.splice(from, to - from, text);
          areas.result.value = all.join(''); for (const listener of changes) listener();
          window.undoMerge = () => { areas.result.value = before; undone(); }; window.redoMerge = redone;
        },
        paint(marks) { window.mergeMarks = marks.map(mark => `${mark.side} ${mark.lines.join('-')} ${mark.kind}${mark.isSettled ? ' settled' : ''}${mark.words ? ` ${mark.words.map(spot => spot.join(':')).join(' ')}` : ''}`); },
        fold(parts) { window.mergeFolds = parts; }, foldTop: () => 0,
        top: (side, line) => line * 19, topLine: () => 0, showLine() {}, caret: () => 0, moveCaret() {}, options() {},
        onScroll() {}, onChange(listener) { changes.push(listener); }, onCaret() {}, layout() {}, focus() {}, dispose() { window.mergeDisposed = (window.mergeDisposed ?? 0) + 1; }
      };
    };
    const run = window.host.run;
    window.host.run = (command, request) => {
      if (command === 'rocketbrain.desktop.git' && request === 'conflicts') return window.shown.actions.conflicts();
      if (command !== 'rocketbrain.desktop.gitMergeWindow') return run(command, request);
      window.merging = request;
      return gitw.showGitMerge({
        open: async title => {
          const root = document.createElement('div'); root.className = 'monaco-workbench rb-workbench merge-window'; root.style.cssText = 'position:fixed;inset:0;z-index:100000';
          document.body.append(root); window.mergeTitle = title;
          let done; const closed = new Promise(resolve => { done = resolve; });
          return { root, focus() {}, close() { root.remove(); done(); }, closed };
        },
        view, settings: () => ({ context: 3, applyChanges: false, resolveImports: false }), dialogs: root => ({ root, closeDialog: undefined, menu: (point, label, entries) => { window.closeMenu?.(); window.closeMenu = gitw.showRecordedMenu(root, point, label, entries); } })
      }, request).then(outcome => { window.lastOutcome = outcome; return outcome; });
    };
  });
  // The Commit tool window in place of the Git window: Merge Conflicts stands first below Changes, and the message Git keeps for
  // the merge fills the box. A commit with unmerged files is refused before anything is added.
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  await until(() => [...document.querySelectorAll('.rb-gitc-page .rb-gitw-row .rb-gitw-text')].some(node => node.textContent === 'Merge Conflicts'));
  const commitRows = () => page.$$eval('.rb-gitc-page .rb-gitw-row', list => list.map(row => [row.querySelector('.rb-gitw-text').textContent, row.querySelector('.rb-gitw-detail')?.textContent ?? '', row.querySelector('.rb-gitw-link')?.textContent ?? '']));
  const name = path.basename(repo.root);
  assert.deepEqual(await commitRows(), [['Changes', '3 files', ''], ['Merge Conflicts', '', 'Resolve'], ['Dates.java', 'src', ''], ['Gone.java', 'src', ''], ['words.txt', name, '']]);
  assert.match(await page.$eval('.rb-gitc-message', node => node.value), /^Merge branch 'long'/);
  await page.$$eval('.rb-gitc-page .rb-gitw-row', list => list.find(row => row.dataset.key === 'changes').querySelector('.rb-gitw-check').click());
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  await until(() => window.notes.some(note => note.title === 'Commit failed'));
  assert.equal(await page.evaluate(() => window.notes.find(note => note.title === 'Commit failed').text), 'Committing is not possible because you have unmerged files.');
  assert.equal(repo.git('ls-files', '-u').split('\n').filter(Boolean).length, 8);
  // Resolve after Merge Conflicts opens the Conflicts dialog.
  const dialog = '.rb-gitd[aria-label="Conflicts"]';
  await page.locator('.rb-gitc-page .rb-gitw-link', { hasText: 'Resolve' }).click();
  await until(dialog => document.querySelectorAll(`${dialog} .rb-gitd-conflicts-row`).length === 3, dialog);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-line`), ['Merging branch long into branch main']);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-head > div`), ['', 'Yours (main)', 'Theirs (long)']);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-group`), ['Unresolved3 files']);
  const rows = () => page.$$eval(`${dialog} .rb-gitd-conflicts-row`, list => list.map(row => [row.querySelector('.rb-gitw-text').textContent, row.querySelector('.rb-gitw-detail')?.textContent ?? '',
    ...[...row.querySelectorAll('.rb-gitd-conflicts-status')].map(node => node.textContent)]));
  assert.deepEqual(await rows(), [['Dates.java', 'src', 'Modified', 'Modified'], ['Gone.java', 'src', 'Deleted', 'Modified'], ['words.txt', name, 'Modified', 'Modified']]);
  assert.deepEqual(await texts(`${dialog} .rb-dialog-actions .rb-dialog-button`), ['Close', 'Accept and Finish', 'Resolve Manually']);
  assert.equal(await page.$eval(`${dialog} .rb-dialog-actions .rb-dialog-button:nth-child(2)`, node => node.disabled), true);
  // View Options groups the files by directory.
  await page.click(`${dialog} .rb-gitd-conflicts-bar button[aria-label="View Options"]`);
  assert.deepEqual(await texts('.rb-tool-window-context-menu [role^=menuitem]'), ['Group by directory']);
  await page.locator('.rb-tool-window-context-menu [role^=menuitem]', { hasText: 'Group by directory' }).click();
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-folder`), ['src']);
  // Resolve All Simple Conflicts resolves words.txt, whose sides changed different words. In Dates.java it settles what meets nothing, which
  // the window keeps for itself, and Gone.java needs a choice. Git still has all three in conflict.
  const groups = () => texts(`${dialog} .rb-gitd-conflicts-group`), badges = () => page.$$eval(`${dialog} .rb-gitd-conflicts-row`, list => Object.fromEntries(list.map(row => [row.dataset.path, row.querySelector('.rb-gitd-conflicts-badge')?.textContent ?? ''])));
  const buttons = () => page.$$eval(`${dialog} .rb-dialog-actions .rb-dialog-button`, list => list.filter(node => node.getClientRects().length).map(node => `${node.disabled ? '-' : ''}${node.textContent}${node.classList.contains('rb-dialog-primary') ? '*' : ''}`));
  const dates = await repo.read('src/Dates.java');
  assert.deepEqual(await badges(), { 'src/Dates.java': '', 'src/Gone.java': '', 'words.txt': '' });
  await page.click(`${dialog} .rb-gitd-conflicts-simple`);
  await until(dialog => /left to you/.test(document.querySelector(`${dialog} .rb-gitd-conflicts-bar`).textContent) && !document.querySelector(`${dialog} .rb-gitd-conflicts-row[data-path="words.txt"] .rb-gitd-conflicts-accept`), dialog);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-bar [role="status"]`), ['3 conflicts resolved. 2 conflicts in 2 files are left to you.']);
  assert.equal(await page.$eval(`${dialog} .rb-gitd-conflicts-simple`, node => node.disabled), true);
  assert.deepEqual([await groups(), await badges()], [['Unresolved2 files', 'Resolved1 file'], { 'src/Dates.java': '2/3', 'src/Gone.java': '', 'words.txt': '1/1' }]);
  assert.deepEqual([await repo.read('words.txt'), await repo.read('src/Dates.java')], ['ONE two THREE\n', dates]);
  assert.equal(repo.git('ls-files', '-u').split('\n').filter(Boolean).length, 8);
  // Close asks as long as a file is resolved only in part.
  await page.locator(`${dialog} .rb-dialog-button`, { hasText: 'Close' }).click();
  const discard = '.rb-gitd[aria-label="Discard Changes?"]'; await page.waitForSelector(discard);
  assert.deepEqual((await texts(`${discard} .rb-dialog-button`)).sort(), ['Continue Merge', 'Discard Changes']);
  await page.locator(`${discard} .rb-dialog-button`, { hasText: 'Continue Merge' }).click(); await until(discard => !document.querySelector(discard), discard);
  assert.ok(await page.$(dialog));
  // Accept of Theirs brings Gone.java back. A deleted file has no merge window.
  await page.locator(`${dialog} .rb-gitd-conflicts-row[data-path="src/Gone.java"]`).click();
  assert.deepEqual(await buttons(), ['Close', '-Accept and Finish', '-Resolve Manually*']);
  await page.locator(`${dialog} .rb-gitd-conflicts-row[data-path="src/Gone.java"] .rb-gitd-conflicts-accept`).nth(1).click();
  await until(dialog => /Resolved2 files/.test(document.querySelector(`${dialog} .rb-gitd-conflicts-rows`).textContent), dialog);
  assert.equal(await repo.read('src/Gone.java'), 'class Gone { int kept; }\n');
  // A resolved file opens with Review Changes; Escape leaves it as it is.
  await page.locator(`${dialog} .rb-gitd-conflicts-row[data-path="words.txt"]`).click();
  assert.deepEqual(await buttons(), ['Close', '-Accept and Finish', 'Review Changes*']);
  await page.click(`${dialog} .rb-dialog-primary`); await page.waitForSelector('.merge-window .rb-gitm');
  assert.equal(await page.$eval('.merge-window .merge-result', node => node.value), 'ONE two THREE\n');
  assert.deepEqual([await texts('.merge-window .rb-gitm-count'), await page.evaluate('window.mergeMarks')], [['All conflicts resolved'], ['ours 0-1 conflict settled', 'theirs 0-1 conflict settled', 'result 0-1 conflict settled']]);
  await page.locator('.merge-window .rb-gitm-footer .rb-dialog-primary').focus(); await page.keyboard.press('Escape');
  await until(() => !document.querySelector('.merge-window')); await until(dialog => !document.querySelector(`${dialog} .rb-dialog-primary`).disabled, dialog);
  assert.deepEqual(await groups(), ['Unresolved1 file', 'Resolved2 files']);
  // Resolve Manually opens the merge window of Dates.java, which goes on from what is settled already.
  await page.locator(`${dialog} .rb-gitd-conflicts-row[data-path="src/Dates.java"]`).click();
  await page.click(`${dialog} .rb-dialog-primary`);
  await page.waitForSelector('.merge-window .rb-gitm');
  assert.equal(await page.evaluate('window.mergeTitle'), `Merge Revisions for ${path.join(repo.root, 'src', 'Dates.java')}`);
  const merge = '.merge-window', result = () => page.$eval(`${merge} .merge-result`, node => node.value), count = () => texts(`${merge} .rb-gitm-count`);
  assert.deepEqual(await texts(`${merge} .rb-gitm-title`), ['Changes from mainShow Details', 'Resultsrc\\Dates.java', 'Changes from longShow Details']);
  assert.deepEqual(await texts(`${merge} .rb-gitm-footer .rb-dialog-button`), ['Accept Left', 'Accept Right', 'Apply Changes', 'Save and Close']);
  const half = 'class Dates {\n  int first = 11;\n  int second = 2;\n  int fifth = 5;\n  int sixth = 6;\n  int tenth = 10;\n}\n', start = 'class Dates {\n  int first = 1;\n  int second = 2;\n  int fifth = 5;\n  int sixth = 6;\n}\n';
  assert.deepEqual([await result(), await count()], [half, ['No changes, 1 conflict']]);
  // Revert starts the file over, after a question.
  const tools = () => page.$$eval(`${merge} .rb-gitm-bar .rb-gitm-tool`, list => list.map(node => `${node.disabled ? '-' : ''}${node.getAttribute('aria-label')}`)), press = label => page.click(`${merge} .rb-gitm-tool[aria-label="${label}"]`);
  const answer = async (title, button) => { const box = `${merge} .rb-gitd[aria-label="${title}"]`; await page.waitForSelector(box); await page.locator(`${box} .rb-dialog-button`, { hasText: button }).click(); await until(box => !document.querySelector(box), box); };
  await press('Revert Conflict Resolution'); await answer('Confirm Revert', 'Cancel'); assert.equal(await result(), half);
  await press('Revert Conflict Resolution'); await answer('Confirm Revert', 'Revert');
  assert.deepEqual([await result(), await count()], [start, ['2 changes, 1 conflict']]);
  assert.deepEqual(await tools(), ['-Previous Difference (Shift+F7)', 'Next Difference (F7)', 'Compare Contents', 'Collapse Unchanged Fragments', 'Apply Non-Conflicting Changes from the Left Side',
    'Apply All Non-Conflicting Changes', 'Apply Non-Conflicting Changes from the Right Side', '-Resolve Simple Conflicts', '-Revert Conflict Resolution', 'Settings']);
  assert.deepEqual(await page.evaluate('window.mergeMarks'), ['ours 1-2 modified 1:14:16', 'result 1-2 modified 1:14:15', 'ours 3-4 conflict 3:14:16', 'theirs 3-4 conflict 3:14:16', 'result 3-4 conflict 3:14:15', 'theirs 5-6 inserted', 'result 5-5 inserted']);
  // Left takes only what the left side changed; then All the rest that meets nothing.
  await press('Apply Non-Conflicting Changes from the Left Side'); assert.deepEqual(await count(), ['1 change, 1 conflict']);
  await press('Apply All Non-Conflicting Changes'); assert.deepEqual([await result(), await count()], [half, ['No changes, 1 conflict']]);
  // Undo takes the step back with its state, Redo does it again.
  await page.evaluate('window.undoMerge()'); assert.deepEqual(await count(), ['1 change, 1 conflict']); await page.evaluate('window.redoMerge()'); assert.deepEqual(await count(), ['No changes, 1 conflict']);
  await page.$eval(`${merge} .merge-result`, (node, value) => { node.value = value; }, half);
  // The conflict takes the left side and gets the right one after it.
  assert.deepEqual([await page.locator(`${merge} .rb-gitm-actions-left button`).count(), await page.locator(`${merge} .rb-gitm-actions-right button`).count()], [2, 2]);
  assert.equal(await page.getAttribute(`${merge} .rb-gitm-actions-left .rb-gitm-skip`, 'title'), 'Ignore\nCtrl+click to resolve conflict');
  await page.click(`${merge} .rb-gitm-actions-left .rb-gitm-take`);
  assert.equal(await page.getAttribute(`${merge} .rb-gitm-actions-right .rb-gitm-take`, 'title'), 'Append');
  // Apply Changes with something left asks first; Escape keeps all for the Conflicts window.
  await page.click(`${merge} .rb-gitm-footer .rb-dialog-primary`); await answer('Unprocessed Changes', 'Back to Resolving');
  await page.locator(`${merge} .rb-gitm-footer .rb-dialog-primary`).focus(); await page.keyboard.press('Escape'); await until(() => !document.querySelector('.merge-window'));
  await until(dialog => !document.querySelector(`${dialog} .rb-dialog-primary`).disabled, dialog);
  assert.deepEqual([await badges(), await repo.read('src/Dates.java')], [{ 'src/Dates.java': '2/3', 'src/Gone.java': '', 'words.txt': '1/1' }, dates]);
  await page.click(`${dialog} .rb-dialog-primary`); await page.waitForSelector('.merge-window .rb-gitm');
  await page.click(`${merge} .rb-gitm-actions-right .rb-gitm-take`);
  const both = 'class Dates {\n  int first = 11;\n  int second = 2;\n  int fifth = 55;\n  int fifth = 50;\n  int sixth = 6;\n  int tenth = 10;\n}\n';
  assert.deepEqual([await result(), await count()], [both, ['All conflicts resolved']]);
  // The Settings menu.
  await press('Settings');
  assert.deepEqual(await texts('.merge-window .rb-tool-window-context-menu [role^=menuitem]'), ['Synchronize Scrolling', 'None', 'Trim whitespaces', 'Ignore whitespaces', 'Lines', 'Words', 'Appearance', 'Help']);
  await page.keyboard.press('Escape');
  // Apply Changes writes the result. With every file resolved Accept and Finish is what is left to press, and only then Git hears of them.
  await page.click(`${merge} .rb-gitm-footer .rb-dialog-primary`);
  await until(dialog => !document.querySelector('.merge-window') && document.querySelector(`${dialog} .rb-dialog-primary:not(:disabled)`)?.textContent === 'Accept and Finish', dialog);
  assert.equal(await repo.read('src/Dates.java'), both);
  assert.deepEqual([await groups(), await buttons()], [['Resolved3 files'], ['Close', 'Accept and Finish*']]);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-line`), ['Every file is resolved']);
  assert.equal(repo.git('ls-files', '-u').split('\n').filter(Boolean).length, 8);
  await page.click(`${dialog} .rb-dialog-primary`); await until(dialog => !document.querySelector(dialog), dialog);
  assert.equal(repo.git('ls-files', '-u'), '');
  assert.equal(await page.evaluate('window.mergeDisposed'), 3);
  // With nothing unmerged the Commit tool window commits the whole merge, with both parents.
  await until(() => ![...document.querySelectorAll('.rb-gitc-page .rb-gitw-row .rb-gitw-text')].some(node => node.textContent === 'Merge Conflicts'));
  if (!await page.$eval('.rb-gitc-page .rb-gitw-row[data-key="changes"] .rb-gitw-check', node => node.checked)) await page.click('.rb-gitc-page .rb-gitw-row[data-key="changes"] .rb-gitw-check');
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  await until(() => window.notes.some(note => note.kind === 'info' && /committed$/.test(note.title) && note.text === "Merge branch 'long'"));
  assert.equal(repo.git('log', '-1', '--format=%P').trim().split(' ').length, 2);
  assert.equal(repo.git('log', '-1', '--format=%s').trim(), "Merge branch 'long'");
  assert.equal(repo.git('status', '--porcelain'), '');
});

test('Resolve Manually hands the files to a program of External Diff Tools, one after the other, and marks each resolved at once', { skip: runtime.skip, timeout: 240000 }, async t => {
  const repo = await conflicted(t), browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: repo.root }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); }); await page.waitForSelector('.rb-gitw-commit');
  // The workbench answers for the program: what the files are is asked of the real repository.
  const seen = [], fs = require('node:fs/promises'); t.after(() => Promise.all(seen.map(one => fs.rm(one.folder, { recursive: true, force: true }))));
  await page.exposeFunction('mergeOutside', async (name, files, folder) => { seen.push({ name, folder, texts: await Promise.all(files.slice(0, 3).map(file => fs.readFile(file, 'utf8'))) }); if (await page.evaluate(() => window.isResolved)) await fs.writeFile(files[3], 'merged outside\n'); });
  await page.evaluate(() => { const { run } = window.host; window.isResolved = false; window.windows = 0; window.host.run = async (command, request) => {
    if (command === 'rocketbrain.desktop.gitMergeWindow') { window.windows++; return undefined; } if (command !== 'rocketbrain.desktop.externalMerge') return run(command, request);
    const { files, folder } = await request.files(); await mergeOutside(request.path, files, folder); return window.isResolved;
  }; void window.shown.actions.conflicts(); });
  const dialog = page.getByRole('dialog', { name: 'Conflicts', exact: true }), resolve = dialog.getByRole('button', { name: 'Resolve Manually' }), names = () => dialog.locator('.rb-gitd-conflicts-row').evaluateAll(all => all.map(row => row.dataset.path)), staged = () => repo.git('ls-files', '-u').split('\n').map(line => line.split('\t')[1]).filter((name, at, all) => name && all.indexOf(name) === at);
  await dialog.locator('[data-path="src/Dates.java"]').click(); await resolve.click();
  // Given up: the window stays as it is, and no other file follows.
  await page.waitForFunction(() => !document.querySelector('.rb-dialog-primary').disabled); assert.deepEqual([seen.map(one => one.name), await names(), await staged()], [['src/Dates.java'], ['src/Dates.java', 'src/Gone.java', 'words.txt'], ['src/Dates.java', 'src/Gone.java', 'words.txt']]); assert.match(seen[0].texts[0], /fifth = 55/); assert.match(seen[0].texts[1], /fifth = 50/); assert.match(seen[0].texts[2], /fifth = 5;/);
  // Resolved: the index has it at once, and the next file with two sides follows. The one that a side deleted is left.
  await page.evaluate(() => { window.isResolved = true; }); await resolve.click(); await page.waitForFunction(() => document.querySelectorAll('.rb-gitd-conflicts-row').length === 1);
  assert.deepEqual([seen.map(one => one.name), await names(), await staged(), await repo.read('words.txt')], [['src/Dates.java', 'src/Dates.java', 'words.txt'], ['src/Gone.java'], ['src/Gone.java'], 'merged outside\n']); assert.equal(await page.evaluate(() => window.windows), 0); assert.equal(repo.git('show', ':src/Dates.java'), 'merged outside');
  await dialog.locator('[data-path="src/Gone.java"] .rb-gitd-conflicts-accept').first().click(); await dialog.getByRole('button', { name: 'Accept and Finish' }).click(); await dialog.waitFor({ state: 'detached' }); assert.deepEqual(await staged(), []);
});

test('without a program for its type a file opens in the merge window', { skip: runtime.skip, timeout: 240000 }, async t => {
  const repo = await conflicted(t), browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), opened = await openGitWindow(page, { root: repo.root }); t.after(() => opened.extension.dispose()); await page.waitForSelector('.rb-gitw-commit');
  await page.evaluate(() => { const { run } = window.host; window.asked = []; window.host.run = async (command, request) => { asked.push(command); return command.startsWith('rocketbrain.desktop.') ? undefined : run(command, request); }; void window.shown.actions.conflicts(); });
  await page.getByRole('dialog', { name: 'Conflicts', exact: true }).getByRole('button', { name: 'Resolve Manually' }).click(); await page.waitForFunction(() => asked.includes('rocketbrain.desktop.gitMergeWindow')); assert.deepEqual(await page.evaluate(() => asked), ['rocketbrain.desktop.externalMerge', 'rocketbrain.desktop.gitMergeWindow']);
});
