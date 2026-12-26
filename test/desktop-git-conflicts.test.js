'use strict';

// The Conflicts dialog and the merge window of Git in a browser, over a repository whose merge stopped at conflicts
// (desktop/workbench/rocketbrainGitConflicts.ts, rocketbrainGitMerge.ts; docs/desktop-03820-git-conflicts.md).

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
  assert.deepEqual([gitMergeCount(0, 1), gitMergeCount(2, 0), gitMergeCount(1, 3)], ['No changes, 1 conflict', '2 changes, no conflicts', '1 change, 3 conflicts']);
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
        show({ ours, result, theirs }) { areas.ours.value = ours; areas.result.value = result; areas.theirs.value = theirs; },
        result: () => areas.result.value,
        track(range) { const key = String(++count); tracked.set(key, [...range]); return key; },
        lines: key => tracked.get(key),
        replace(key, text) {
          const [from, to] = tracked.get(key), list = lines(areas.result.value), put = lines(text), moved = put.length - (to - from);
          list.splice(from, to - from, ...put); areas.result.value = list.join('');
          for (const [other, range] of tracked) if (other !== key && range[0] >= to) tracked.set(other, [range[0] + moved, range[1] + moved]);
          tracked.set(key, [from, from + put.length]); for (const listener of changes) listener();
        },
        paint(marks) { window.mergeMarks = marks.map(mark => `${mark.side} ${mark.lines.join('-')} ${mark.kind}`); },
        top: (side, line) => line * 19, topLine: () => 0, showLine() {}, caret: () => 0, moveCaret() {}, options() {},
        onScroll() {}, onChange(listener) { changes.push(listener); }, onCaret() {}, layout() {}, focus() {}, dispose() { window.mergeDisposed = true; }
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
        view, dialogs: root => ({ root, closeDialog: undefined, menu: (point, label, entries) => { window.closeMenu?.(); window.closeMenu = gitw.showRecordedMenu(root, point, label, entries); } })
      }, request);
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
  assert.deepEqual(await rows(), [['Dates.java', 'src', 'Modified', 'Modified'], ['Gone.java', 'src', 'Deleted', 'Modified'], ['words.txt', '', 'Modified', 'Modified']]);
  assert.deepEqual(await texts(`${dialog} .rb-dialog-actions .rb-dialog-button`), ['Close', 'Accept and Finish', 'Resolve Manually']);
  assert.equal(await page.$eval(`${dialog} .rb-dialog-actions .rb-dialog-button:nth-child(2)`, node => node.disabled), true);
  // View Options groups the files by directory.
  await page.click(`${dialog} .rb-gitd-conflicts-bar button[aria-label="View Options"]`);
  assert.deepEqual(await texts('.rb-tool-window-context-menu [role^=menuitem]'), ['Group by directory']);
  await page.locator('.rb-tool-window-context-menu [role^=menuitem]', { hasText: 'Group by directory' }).click();
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-folder`), ['src']);
  // Resolve All Simple Conflicts resolves words.txt, whose sides changed different words; Accept of Theirs brings Gone.java back.
  await page.click(`${dialog} .rb-gitd-conflicts-simple`);
  await until(dialog => document.querySelectorAll(`${dialog} .rb-gitd-conflicts-row`).length === 2, dialog);
  assert.equal(await repo.read('words.txt'), 'ONE two THREE\n');
  await page.locator(`${dialog} .rb-gitd-conflicts-row[data-path="src/Gone.java"] .rb-gitd-conflicts-accept`).nth(1).click();
  await until(dialog => document.querySelectorAll(`${dialog} .rb-gitd-conflicts-row`).length === 1, dialog);
  assert.equal(await repo.read('src/Gone.java'), 'class Gone { int kept; }\n');
  // Resolve Manually opens the merge window of Dates.java; the result starts from the common text.
  await page.click(`${dialog} .rb-dialog-primary`);
  await page.waitForSelector('.merge-window .rb-gitm');
  assert.equal(await page.evaluate('window.mergeTitle'), `Merge Revisions for ${path.join(repo.root, 'src', 'Dates.java')}`);
  const merge = '.merge-window';
  assert.deepEqual(await texts(`${merge} .rb-gitm-title`), ['Changes from mainShow Details', 'Resultsrc\\Dates.java', 'Changes from longShow Details']);
  assert.deepEqual(await texts(`${merge} .rb-gitm-footer .rb-dialog-button`), ['Accept Left', 'Accept Right', 'Apply Changes', 'Save and Close']);
  assert.equal(await page.$eval(`${merge} .merge-result`, node => node.value), 'class Dates {\n  int first = 1;\n  int second = 2;\n  int fifth = 5;\n  int sixth = 6;\n}\n');
  assert.deepEqual(await texts(`${merge} .rb-gitm-count`), ['2 changes, 1 conflict']);
  const tools = () => page.$$eval(`${merge} .rb-gitm-bar .rb-gitm-tool`, list => list.map(node => `${node.disabled ? '-' : ''}${node.getAttribute('aria-label')}`));
  assert.deepEqual(await tools(), ['-Previous Difference (Shift+F7)', 'Next Difference (F7)', '-Compare Contents', '-Collapse Unchanged Fragments', 'Apply Non-Conflicting Changes from the Left Side',
    'Apply All Non-Conflicting Changes', 'Apply Non-Conflicting Changes from the Right Side', '-Resolve Simple Conflicts', '-Revert Conflict Resolution', 'Settings']);
  assert.deepEqual(await page.evaluate('window.mergeMarks'), ['ours 1-2 modified', 'result 1-2 modified', 'ours 3-4 conflict', 'theirs 3-4 conflict', 'result 3-4 conflict', 'theirs 5-6 inserted', 'result 5-5 inserted']);
  // All takes the changes of both sides that meet nothing; then the conflict takes the left side and gets the right one after it.
  await page.click(`${merge} .rb-gitm-tool[aria-label="Apply All Non-Conflicting Changes"]`);
  assert.equal(await page.$eval(`${merge} .merge-result`, node => node.value), 'class Dates {\n  int first = 11;\n  int second = 2;\n  int fifth = 5;\n  int sixth = 6;\n  int tenth = 10;\n}\n');
  assert.deepEqual(await texts(`${merge} .rb-gitm-count`), ['No changes, 1 conflict']);
  assert.deepEqual([await page.locator(`${merge} .rb-gitm-actions-left button`).count(), await page.locator(`${merge} .rb-gitm-actions-right button`).count()], [2, 2]);
  assert.equal(await page.getAttribute(`${merge} .rb-gitm-actions-left .rb-gitm-skip`, 'title'), 'Ignore\nCtrl+click to resolve conflict');
  await page.click(`${merge} .rb-gitm-actions-left .rb-gitm-take`);
  assert.equal(await page.getAttribute(`${merge} .rb-gitm-actions-right .rb-gitm-take`, 'title'), 'Append');
  await page.click(`${merge} .rb-gitm-actions-right .rb-gitm-take`);
  assert.equal(await page.$eval(`${merge} .merge-result`, node => node.value), 'class Dates {\n  int first = 11;\n  int second = 2;\n  int fifth = 55;\n  int fifth = 50;\n  int sixth = 6;\n  int tenth = 10;\n}\n');
  assert.deepEqual(await texts(`${merge} .rb-gitm-count`), ['No changes, no conflicts']);
  // The Settings menu.
  await page.click(`${merge} .rb-gitm-tool[aria-label="Settings"]`);
  assert.deepEqual(await texts('.merge-window .rb-tool-window-context-menu [role^=menuitem]'), ['Synchronize Scrolling', 'None', 'Trim whitespaces', 'Ignore whitespaces', 'Lines', 'Words', 'Appearance', 'Help']);
  await page.keyboard.press('Escape');
  // Apply Changes saves the result and marks the file resolved; with no conflict left, Conflicts closes.
  await page.click(`${merge} .rb-gitm-footer .rb-dialog-primary`);
  await until(() => !document.querySelector('.merge-window') && !document.querySelector('.rb-gitd[aria-label="Conflicts"]'));
  assert.equal(await repo.read('src/Dates.java'), 'class Dates {\n  int first = 11;\n  int second = 2;\n  int fifth = 55;\n  int fifth = 50;\n  int sixth = 6;\n  int tenth = 10;\n}\n');
  assert.equal(repo.git('ls-files', '-u'), '');
  assert.equal(await page.evaluate('window.mergeDisposed'), true);
  // With nothing unmerged the Commit tool window commits the whole merge, with both parents.
  await until(() => ![...document.querySelectorAll('.rb-gitc-page .rb-gitw-row .rb-gitw-text')].some(node => node.textContent === 'Merge Conflicts'));
  if (!await page.$eval('.rb-gitc-page .rb-gitw-row[data-key="changes"] .rb-gitw-check', node => node.checked)) await page.click('.rb-gitc-page .rb-gitw-row[data-key="changes"] .rb-gitw-check');
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  await until(() => window.notes.some(note => note.kind === 'info' && /committed: Merge branch 'long'/.test(note.title)));
  assert.equal(repo.git('log', '-1', '--format=%P').trim().split(' ').length, 2);
  assert.equal(repo.git('log', '-1', '--format=%s').trim(), "Merge branch 'long'");
  assert.equal(repo.git('status', '--porcelain'), '');
});
