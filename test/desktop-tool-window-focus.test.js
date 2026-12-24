'use strict';

// The keys, menu rows and buttons of the tool windows that are drawn here (Find, Run, Debug, Services, Commit …). Each of them ends
// in the focus() of the tree view of Code OSS below the drawn window, which is hidden and takes no focus: the window opened, the
// focus stayed in the editor, and the key that should hide it opened it again and again.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { openDebugWindows } = require('./helpers/debug-window-page');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 };
async function onPage(options, run) {
  const app = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await app.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
    await openDebugWindows(page, options);
    // The tree view of Code OSS as its pane holds it: a node of its own, the first in the body, that takes the focus.
    await page.evaluate(() => {
      const body = document.querySelector('.pane-body'), node = document.createElement('div'), editor = document.createElement('textarea');
      node.className = 'tree-explorer-viewlet-tree-view'; node.tabIndex = 0; body.prepend(node); editor.className = 'editor'; document.querySelector('.composite.title').append(editor);
      window.tree = { container: body, asked: [], focus(...args) { this.asked.push(args); node.focus(); } };
      window.views = trees => ({ getView: id => trees[id] ? { treeView: trees[id] } : null });
      // Where the focus is after the tree was asked for it from the editor.
      window.focusBy = tree => { editor.focus(); tree.focus(); const now = document.activeElement; return now === editor ? 'editor' : now.getAttribute('role') ?? now.className; };
    });
    await run(page);
    assert.deepEqual(errors, []);
  } finally { await app.close(); }
}

test('the focus asked of the hidden tree goes to the console of Run, and to an empty window itself', browser, () => onPage({ kind: 'run' }, async page => {
  assert.equal(await page.evaluate(() => focusBy(tree)), 'editor', 'the hidden tree alone takes no focus');
  await page.evaluate(() => dbg.passTreeFocus(views({ 'rocketbrain.java.runTool': tree }), () => {}, { 'rocketbrain.java.runTool': () => side.focus() }));
  assert.match(await page.evaluate(() => focusBy(tree)), /^rb-dbg\b/, 'nothing has run yet');
  assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none');
  await page.evaluate(() => { window.program = maker.start('Shop', { run: true }); program.print('hello\n'); }); await page.waitForTimeout(100);
  await page.evaluate(() => focusBy(tree));
  assert.ok(await page.evaluate(() => document.querySelector('.rb-dbg').contains(document.activeElement) && document.activeElement.textContent.includes('hello')), 'the console has the focus');
}));

test('Services gives the focus to its tree', browser, () => onPage({ services: { state: { configurations: [{ id: 'cover', name: 'Cover', type: 'application' }], selected: null, recent: [], pinned: [], expanded: false, file: null }, kept: JSON.stringify({ shop: { types: ['application'] } }) } }, async page => {
  await page.evaluate(() => dbg.passTreeFocus(views({ 'rocketbrain.java.servicesTool': tree }), () => {}, { 'rocketbrain.java.servicesTool': () => made.focus() }));
  assert.equal(await page.evaluate(() => focusBy(tree)), 'tree');
  assert.ok(await page.evaluate(() => document.querySelector('.rb-svc-left').contains(document.activeElement)));
}));

test('a window drawn when it opens gets the focus in its first list that is shown; another tree keeps its own focus', browser, () => onPage({ kind: 'run' }, async page => {
  const found = await page.evaluate(() => {
    const pane = document.createElement('div'), listeners = [], trees = {}, make = html => { const node = document.createElement('div'); node.className = 'rb-gitw'; node.innerHTML = html; return node; };
    pane.className = 'pane-body rb-gitw-body'; document.querySelector('.pane').append(pane);
    const commit = { container: pane, focus() { this.plain = true; } }, project = { container: document.createElement('div'), focus(...args) { this.args = args; } };
    let drawn;
    dbg.passTreeFocus({ getView: id => trees[id] ? { treeView: trees[id] } : null, onViewsRegistered(listener) { listeners.push(listener); return { dispose() {} }; } }, () => { if (drawn) pane.replaceChildren(drawn); }, {});
    // The views of an extension are registered after this ran.
    trees['rocketbrain.gitCommit'] = commit; trees['rocketbrain.messages'] = project; for (const listener of [...listeners, ...listeners]) listener();
    drawn = make('<div role="tree" tabindex="0" hidden></div><input aria-label="Filter"><div role="tree" tabindex="0" id="changes">Changes</div>'); const first = focusBy(commit), at = document.activeElement.id;
    // The focus that is in the window already stays where it is.
    pane.querySelector('input').focus(); commit.focus(); const kept = document.activeElement.tagName;
    drawn = make('<textarea disabled></textarea><input id="field">'); pane.replaceChildren(); focusBy(commit); const field = document.activeElement.id;
    drawn = undefined; pane.replaceChildren(); commit.focus(); project.focus(true, 'row');
    return { first, at, kept, field, plain: commit.plain, args: project.args };
  });
  assert.deepEqual(found, { first: 'tree', at: 'changes', kept: 'INPUT', field: 'field', plain: true, args: [true, 'row'] });
}));

test('every drawn tool window of the workbench passes the focus on', async () => {
  const ids = ['rocketbrain.java.findResults', 'rocketbrain.java.runTool', 'rocketbrain.java.debugTool', 'rocketbrain.java.coverTool', 'rocketbrain.java.servicesTool', 'rocketbrain.java.buildOutput', 'rocketbrain.java.hierarchy',
    'rocketbrain.java.coverage', 'rocketbrain.gitLog', 'rocketbrain.gitCommit', 'rocketbrain.gitChanges', 'rocketbrain.endpoints', 'rocketbrain.databaseChanges', 'rocketbrain.messages', 'rocketbrain.jsonPath', 'rocketbrain.dependencies', 'rocketbrain.moduleDependencies'];
  const given = [], toolTrees = Object.fromEntries(ids.map(id => {
    const node = { ownerDocument: { activeElement: null }, contains: element => element === node, querySelectorAll: () => [], focus() { this.ownerDocument.activeElement = node; given.push(id); } };
    return [id, { container: { querySelector: selector => selector.includes('.rb-gitw') ? node : null }, focus() { given.push(id + ' (hidden)'); } }];
  }));
  createWorkbench('intellij', false, 1, [], { toolTrees });
  await flush();
  for (const id of ids) toolTrees[id].focus();
  assert.deepEqual(given, ids);
});
