'use strict';

// The Clone Repository dialog (desktop/workbench/rocketbrainCloneRepository.ts) in a browser: which control has the keys in each of its
// steps, what is left of it while the Java import runs, and which destinations it can open.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { missingCheckout, workbenchBundle } = require('./helpers/code-oss-bundle');
const { validateCloneRequest } = require('../src/git/clone-core');

const runtime = browserRuntime(), skip = runtime.skip || false;
const MODULES = `export { openCloneRepositoryDialog } from './rocketbrainCloneRepository'; export { keepFocusAfterPopups } from './rocketbrainToolWindowLayouts'; export { keepDialogFocus, gitDialog } from './rocketbrainGitDialogs'; export { showNewListPopup } from './rocketbrainNewElement';`;
const LOOSE = `isWindows: true, normalize: text => text, URI: { file: text => ({ fsPath: text }), parse: text => text }`;
const PLACE = 'C:\\work\\shop';

/** A window with two editors and the dialog in it. `policy` says where projects open. The window behind notes the keys that reach it. */
async function open(t, { policy = 'ask', mode = 'java', isReal = false } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.setDefaultTimeout(5000); page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!doctype html><style>body { margin: 0; } main { position: relative; width: 1000px; height: 700px; } textarea { position: absolute; top: 0; width: 200px; height: 60px; } .rb-clone-backdrop, .rb-dialog-backdrop { position: fixed; inset: 0; display: grid; place-items: center; background: #0008; }
    .rb-clone-dialog, .rb-dialog { width: 600px; background: white; } [hidden] { display: none; }</style><main><textarea id="editor" style="left:0"></textarea><textarea id="other" style="left:250px"></textarea></main>`);
  await page.addScriptTag({ content: await workbenchBundle(MODULES, 'made', { loose: LOOSE, isReal }) });
  // What the clone command answers: the path as it resolved it.
  await page.exposeFunction('resolved', request => isReal ? validateCloneRequest(request).destination : request.destination);
  await page.evaluate(({ policy, mode }) => {
    const root = document.querySelector('main'); made.keepFocusAfterPopups(root); made.keepDialogFocus(root);
    Object.assign(window, { root, heard: [], ran: [], answers: {} });
    addEventListener('keydown', event => { if ((event.ctrlKey || event.altKey || /^F\d/u.test(event.key)) && !['Alt', 'Control'].includes(event.key)) window.heard.push(event.key); });
    const later = id => new Promise(resolve => { window.answers[id] = resolve; });
    window.host = { root, disposed: false, closeDialog: undefined, notifications: { info: text => window.ran.push(text) }, context: { getContextKeyValue: () => 1 }, configuration: { getValue: () => policy }, currentMode: () => mode,
      element: (tag, className) => Object.assign(document.createElement(tag), { className }), workspaceTrust: { setUrisTrust: async (_, isTrusted) => { window.isTrusted = isTrusted; }, getUriTrustInfo: async () => ({ trusted: window.isTrusted }) },
      commands: { executeCommand: async (id, request) => {
        if (id === 'rocketbrain.cloneRepository') { const end = await later('clone'); return end ?? { status: 'cloned', destination: await window.resolved(request) }; }
        if (id === 'rocketbrain.cancelClone') { window.ran.push('cancel'); return { status: 'cancel-requested' }; }
        if (id === 'rocketbrain.openClonedProject') { window.ran.push('open ' + request.path); return later('open'); }
        if (id === 'rocketbrain.cloneListRepositories') return request.page ? later('page') : { status: 'listed', repositories: [{ name: 'shop', url: 'https://example.org/a/shop.git' }], nextPage: 2 };
        if (id.startsWith('rocketbrain.cloneKnown') || id.startsWith('rocketbrain.cloneAccounts')) return { status: 'listed', accounts: [{ provider: 'github', server: 'https://github.com', accountLabel: 'me', accountId: 'a'.repeat(64) }] };
        return undefined;
      } } };
  }, { policy, mode });
  const wait = (time = 60) => page.waitForTimeout(time);
  const focus = async () => { await wait(); return page.evaluate(() => { const at = document.activeElement; return at.id || at.getAttribute('aria-label') || (at === document.body ? 'nothing' : at.textContent); }); };
  const step = () => page.evaluate(() => document.querySelector('.rb-clone-dialog')?.querySelector('.rb-clone-question')?.textContent ?? (document.querySelector('.rb-clone-dialog') ? 'form' : 'closed'));
  const answer = async (id, value) => { await page.waitForFunction(id => window.answers[id], id); await page.evaluate(({ id, value }) => { window.answers[id](value); delete window.answers[id]; }, { id, value }); await wait(); };
  const press = async name => { await page.getByRole('button', { name, exact: true }).click(); await wait(); };
  const show = async () => { await page.locator('#editor').click(); await page.evaluate(() => made.openCloneRepositoryDialog(window.host)); await wait(); };
  const fill = async place => { await page.getByLabel('URL', { exact: true }).fill('https://example.org/a/shop.git'); await page.getByLabel('Clone into').fill(place); };
  return { page, errors, wait, focus, step, answer, press, show, fill, heard: () => page.evaluate(() => window.heard.splice(0)), ran: () => page.evaluate(() => window.ran.splice(0)) };
}

test('each step of a clone has the keys, and the window behind it has none', { skip }, async t => {
  const { page, errors, focus, step, answer, show, fill, heard } = await open(t), beside = async () => { for (const key of ['Control+z', 'F2', 'Alt+1']) await page.keyboard.press(key); return heard(); };
  await show(); await page.keyboard.type('https://example.org/a/shop.git'); assert.equal(await page.getByLabel('URL', { exact: true }).inputValue(), 'https://example.org/a/shop.git', 'the address can be typed at once');
  await fill(PLACE); await page.getByRole('button', { name: 'Clone', exact: true }).focus(); await page.keyboard.press('Enter');
  // The dialog itself: Cancel would take a second Enter.
  assert.deepEqual([await focus(), await step(), await beside()], ['Clone Repository', 'Cloning repository…', []]); await page.keyboard.press('Enter'); assert.equal(await step(), 'Cloning repository…');
  await answer('clone'); assert.deepEqual([await focus(), await step(), await beside()], ['Yes', 'Would you like to create a project from the cloned sources?', []]);
  await page.keyboard.press('Enter'); assert.deepEqual([await focus(), await step(), await beside()], ['Trust Project', 'Trust this project?', []]);
  await page.keyboard.press('Enter'); assert.deepEqual([await focus(), await step(), await beside()], ['This Window', 'Where would you like to open the cloned project?', []]);
  // A press beside the buttons changes nothing of it.
  for (const [x, y] of [[4, 4], await page.locator('.rb-clone-question').boundingBox().then(box => [box.x + 20, box.y + 5])]) { await page.mouse.click(x, y); assert.equal(await focus(), 'This Window'); }
  await page.keyboard.press('Escape'); assert.deepEqual([await focus(), await step(), errors], ['editor', 'closed', []]);
});

test('Enter held on Clone answers no question', { skip }, async t => {
  const { page, focus, step, answer, show, fill, ran } = await open(t, { policy: 'thisWindow' }), held = async () => { for (let i = 0; i < 4; i++) { await page.keyboard.down('Enter'); await focus(); } };
  await show(); await fill(PLACE); await page.getByRole('button', { name: 'Clone', exact: true }).focus(); await page.keyboard.down('Enter'); await answer('clone'); await held(); assert.match(await step(), /create a project/u);
  await page.keyboard.up('Enter'); await held(); assert.equal(await step(), 'Trust this project?'); await page.keyboard.up('Enter'); assert.deepEqual(await ran(), []);
});

test('Escape held while it clones cancels the clone and leaves the form with what was typed', { skip }, async t => {
  const { page, focus, step, answer, press, show, fill, ran } = await open(t);
  await show(); await fill(PLACE); await press('Clone'); await page.keyboard.down('Escape'); await page.keyboard.down('Escape'); assert.deepEqual([await ran(), await step()], [['cancel'], 'Cloning repository…']);
  await answer('clone', { status: 'cancelled' }); await page.keyboard.down('Escape'); assert.deepEqual([await focus(), await step(), await page.getByLabel('Clone into').inputValue()], ['URL', 'form', PLACE]);
  // A new press closes it.
  await page.keyboard.up('Escape'); await page.keyboard.press('Escape'); assert.deepEqual([await focus(), await step()], ['editor', 'closed']);
});

test('a dialog over the Clone window leads back to it, also when the window has drawn itself anew meanwhile', { skip }, async t => {
  const { page, errors, focus, step, answer, press, show } = await open(t), closer = () => page.evaluate(() => typeof window.host.closeDialog);
  for (const isNew of [false, true]) {
    await show(); await page.getByRole('tab', { name: /^GitHub[^ ]/u }).click(); await press('Load more'); await page.getByLabel('Search repositories').focus();
    await page.evaluate(() => { void made.gitDialog(window.host, { title: 'Message', width: 300, cancel: null }, () => ({ read: () => true })); }); assert.equal(await focus(), 'OK');
    if (isNew) await answer('page', { status: 'listed', page: 2, repositories: [{ name: 'tools', url: 'https://example.org/a/tools.git' }] });
    await page.keyboard.press('Escape'); assert.deepEqual([await focus(), await step(), await closer()], [isNew ? 'Clone Repository' : 'Search repositories', 'form', 'function']);
    // It is still the open window: no other one opens over it, and Escape closes it.
    await page.evaluate(() => { made.openCloneRepositoryDialog(window.host); void made.showNewListPopup(window.host, { title: 'New', rows: [{ id: 'file', label: 'File' }] }); }); assert.deepEqual([await page.locator('.rb-clone-backdrop').count(), await page.locator('.rb-new-popup').count()], [1, 0]);
    await page.keyboard.press('Escape'); assert.deepEqual([await focus(), await step(), await closer(), errors], ['editor', 'closed', 'undefined', []]);
  }
});

test('a dialog that has drawn itself anew under another one has the keys, and Tab stays in it', { skip }, async t => {
  const { page, focus } = await open(t), ask = title => page.evaluate(title => { void made.gitDialog(window.host, { title, width: 300 }, body => { const field = document.createElement('input'); field.setAttribute('aria-label', title + ' field'); body.append(field); return { focus: field, read: () => field.value }; }); }, title);
  for (const [key, next] of [['Tab', 'First field'], ['Shift+Tab', 'Cancel']]) {
    await page.locator('#editor').click(); await ask('First'); await ask('Second'); assert.equal(await focus(), 'Second field');
    await page.evaluate(() => { const old = document.querySelector('[aria-label="First field"]'); old.replaceWith(old.cloneNode()); });
    await page.keyboard.press('Escape'); assert.equal(await focus(), 'First'); await page.keyboard.press(key); assert.equal(await focus(), next);
    await page.keyboard.press('Escape'); assert.deepEqual([await focus(), await page.evaluate(() => typeof window.host.closeDialog)], ['editor', 'undefined']);
  }
});

test('a list of repositories that arrives leaves the keys to the field that has them', { skip }, async t => {
  const { page, focus, answer, press, show } = await open(t);
  await show(); await page.getByRole('tab', { name: /^GitHub[^ ]/u }).click(); assert.match(await focus(), /^GitHub/u); await press('Load more');
  const place = page.getByLabel('Clone into'); await place.fill('C:\\wo\\shop'); for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  await answer('page', { status: 'listed', page: 2, repositories: [{ name: 'tools', url: 'https://example.org/a/tools.git' }] }); assert.equal(await page.getByRole('button', { name: 'tools', exact: true }).count(), 1);
  assert.equal(await focus(), 'Clone into'); await page.keyboard.type('rk'); assert.equal(await place.inputValue(), PLACE);
});

test('while the Java import runs nothing is left of the dialog, and it takes no focus when the import has ended', { skip }, async t => {
  const { page, errors, focus, step, answer, press, show, fill, heard } = await open(t, { policy: 'thisWindow' });
  const start = async () => { await show(); await fill(PLACE); await press('Clone'); await answer('clone'); await press('Yes'); await press('Trust Project'); };
  const texts = () => page.evaluate(() => ['editor', 'other', 'name'].map(id => { const field = document.getElementById(id), text = field?.value; if (field) field.value = ''; return text; }));
  await start(); assert.deepEqual([await step(), await page.locator('.rb-clone-backdrop').count(), await focus()], ['closed', 0, 'editor']);
  // A list of the window hands its shortcuts on: no dialog is over it.
  await page.evaluate(() => { const list = Object.assign(document.createElement('div'), { id: 'list', tabIndex: 0 }); window.root.append(list); list.focus(); }); await page.keyboard.press('Alt+1'); assert.deepEqual(await heard(), ['1']);
  await page.locator('#other').click(); await page.keyboard.type('ab'); await answer('open', { status: 'imported' }); await page.keyboard.type('c'); assert.deepEqual(await texts(), ['', 'abc', undefined]);
  // A dialog that was opened meanwhile keeps its field and stays the open one.
  await start(); await page.evaluate(() => { void made.gitDialog(window.host, { title: 'New Branch', width: 300 }, body => { const field = Object.assign(document.createElement('input'), { id: 'name' }); body.append(field); return { focus: field, read: () => field.value }; }); });
  await page.keyboard.type('ab'); await answer('open', { status: 'imported' }); await page.keyboard.type('c'); assert.deepEqual([await texts(), await page.evaluate(() => typeof window.host.closeDialog)], [['', '', 'abc'], 'function']);
  await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => typeof window.host.closeDialog), 'undefined');
  // It comes back with the keys when the project could not be opened, and gives them back to where they were by then.
  await start(); await page.locator('#other').click(); await answer('open', { status: 'engine-not-ready' }); assert.deepEqual([await focus(), await step(), await page.locator('.rb-clone-status').textContent()], ['Trust Project', 'Trust this project?', 'The Java engine is not ready. Start it and try opening the project again.']);
  await page.keyboard.press('Escape'); assert.deepEqual([await focus(), await step(), await page.evaluate(() => typeof window.host.closeDialog), errors], ['other', 'closed', 'undefined', []]);
});

test('a dialog that comes back after a failed import is the open one, whatever was open by then', { skip }, async t => {
  const { page, errors, focus, step, answer, press, show, fill } = await open(t, { policy: 'thisWindow' }), closer = () => page.evaluate(() => typeof window.host.closeDialog);
  const lists = () => page.locator('.rb-new-popup').count(), again = async () => { await page.evaluate(() => made.openCloneRepositoryDialog(window.host)); return page.locator('.rb-clone-backdrop').count(); };
  const start = async () => { await show(); await fill(PLACE); await press('Clone'); await answer('clone'); await press('Yes'); await press('Trust Project'); };
  // A list in which a key was pressed ends with the focus. Another one closes at the first press in the dialog, which keeps the keys.
  for (const isUsed of [true, false]) {
    await start(); await page.evaluate(() => { void made.showNewListPopup(window.host, { title: 'New', rows: [{ id: 'file', label: 'File' }, { id: 'folder', label: 'Folder' }] }); }); if (isUsed) await page.keyboard.press('ArrowDown');
    await answer('open', { status: 'engine-not-ready' }); assert.deepEqual([await focus(), await lists(), await closer(), await again()], ['Trust Project', isUsed ? 0 : 1, 'function', 1]);
    const box = await page.locator('.rb-clone-question').boundingBox(); await page.mouse.click(box.x + 20, box.y + 5); assert.deepEqual([await focus(), await lists(), await closer(), await again()], [isUsed ? 'Trust Project' : 'Clone Repository', 0, 'function', 1]);
    await page.keyboard.press('Escape'); assert.deepEqual([await step(), await closer()], ['closed', 'undefined']); await focus();
  }
  // A dialog under it is the open one again when this one closes.
  await start(); await page.evaluate(() => { void made.gitDialog(window.host, { title: 'New Branch', width: 300 }, body => { const field = Object.assign(document.createElement('input'), { id: 'name' }); body.append(field); return { focus: field, read: () => field.value }; }); });
  await answer('open', { status: 'engine-not-ready' }); assert.deepEqual([await focus(), await again()], ['Trust Project', 1]); await page.keyboard.press('Escape'); assert.deepEqual([await focus(), await step(), await closer(), await again()], ['name', 'closed', 'function', 0]);
  await page.keyboard.press('Escape'); assert.deepEqual([await focus(), await closer(), errors], ['editor', 'undefined', []]);
});

test('a clone opens from every destination that the clone command takes', { skip: skip || missingCheckout || process.platform !== 'win32' && 'the paths of Windows' }, async t => {
  const { page, wait, answer, press, show, fill, ran, step } = await open(t, { policy: 'newWindow', isReal: true });
  const drive = path.resolve('/').slice(0, 2);
  for (const [typed, made = PLACE] of [[PLACE], ['C:/work/shop'], [`${PLACE}\\`], [`${PLACE} `], [` ${PLACE}`], [`${PLACE} \\`, `${PLACE} `], [`${PLACE}\u3000/`, `${PLACE}\u3000`], ['C:\\work\\x\\..\\shop'], ['C:\\..\\work\\shop'], ['\\\\server\\share\\..\\shop', '\\\\server\\share\\shop'], ['\\\\server\\share\\x\\..\\shop', '\\\\server\\share\\shop'], ['C:\\work\\.\\shop'], ['C:\\work\\\\shop'], ['\\\\server\\share\\shop', '\\\\server\\share\\shop'], ['/work/shop', `${drive}\\work\\shop`]]) {
    await show(); await fill(typed); await press('Clone'); await answer('clone'); await press('Yes'); await press('Trust Project');
    assert.deepEqual([await ran(), await step()], [[`open ${made}`], 'closed'], JSON.stringify(typed)); await answer('open', { status: 'imported' }); await ran(); await wait();
  }
  // Another folder than the one that was chosen gets no trust.
  await page.evaluate(() => { window.resolved = async () => 'C:\\work\\other'; }); await show(); await fill(PLACE); await press('Clone'); await answer('clone'); await press('Yes'); await press('Trust Project');
  assert.deepEqual([await ran(), await page.locator('.rb-clone-status').textContent()], [[], 'The cloned location differs from the selected destination.']);
});
