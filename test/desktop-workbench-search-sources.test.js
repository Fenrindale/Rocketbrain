'use strict';

// The sources of the All tab, the Git tab, the scope that widens itself and the settings of Search Everywhere
// (docs/desktop-05840-search-everywhere-sources.md), in the workbench.
const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const NAMES = ['waitForAll', 'showNotifications', 'waitTimeout', 'recentFilesFirst', 'showText', 'typoTolerantActions', 'showGitTab'], key = name => `rocketbrain.workbench.searchEverywhere.${name}`;
const pause = (time = 320) => new Promise(resolve => setTimeout(resolve, time));
const file = (label, more = {}) => ({ type: 'file', label, description: `src/demo/${label}`, preview: '', external: false, folder: 'src/demo', ...more });
const commit = 'a1b2c3d4'.repeat(5);

function open(product, { found = () => [], git = () => [], runs = [], settings = {}, extra = {} } = {}) {
  const asked = [], gitAsked = [], shown = [], ran = [], copied = [], values = new Map(Object.entries(settings).map(([name, value]) => [key(name), value]));
  const configurationService = { getValue: name => values.get(name), keys: () => ({ default: NAMES.map(key) }), inspect: () => ({}), async updateValue(name, value) { values.set(name, value); } };
  const workbench = createWorkbench(product, false, 1, [], { configurationService, nativeHostService: { windowId: 1, async writeClipboardText(text) { copied.push(text); } }, externalCommands: {
    'rocketbrain.searchEverywhere.collect': async request => { asked.push(request); const made = await found(request); return Array.isArray(made) ? { revision: request.revision, items: made.map((item, index) => ({ id: `${request.revision}:${index}`, ...item })) } : { revision: request.revision, items: [], ...made }; },
    'rocketbrain.searchEverywhere.closeSession': () => {}, 'rocketbrain.searchEverywhere.openResult': request => { shown.push(request); },
    'rocketbrain.gitWindow.request': async request => { gitAsked.push(request); return { value: await git(request) }; },
    'rocketbrain.desktop.git': (...args) => { shown.push(args); },
    'rocketbrain.java.workbench.runAnythingCatalog': () => ({ sessionId: 'runs', rows: runs.map((label, index) => ({ id: String(index), label, kind: 'configuration' })), directories: [] }),
    'rocketbrain.java.workbench.runAnythingExecute': request => { ran.push(request); }, ...extra } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]), box = () => workbench.root.querySelector('.rb-se');
  const find = predicate => box() && descendants(box()).find(predicate), text = element => element.textContent ?? element.children.map(text).join('');
  const part = name => find(element => element.className === name), named = label => find(element => element.attributes.get('aria-label') === label);
  const rows = () => descendants(box()).filter(element => element.className === 'rb-se-row');
  return { workbench, asked, gitAsked, shown, ran, copied, box, find, part, named, rows, text, tabs: () => descendants(box()).filter(element => element.className === 'rb-se-tab').map(element => element.textContent),
    texts: () => rows().map(row => row.children.map(text).filter(Boolean).join(' ')), show: async options => { await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', options); await pause(); },
    type: async (value, time) => { const input = named('Search Everywhere query'); input.value = value; input.listeners.get('input')(); await pause(time); },
    press: async (name, more = {}) => { box().listeners.get('keydown')({ key: name, ctrlKey: false, altKey: false, shiftKey: false, preventDefault() {}, stopPropagation() {}, ...more }); await pause(60); },
    pick: async label => { const row = rows().find(element => element.children.map(text).join(' ').includes(label)); assert.ok(row, label); row.listeners.get('click')({ shiftKey: false }); await pause(60); },
    box_: () => find(element => element.tag === 'input' && element.type === 'checkbox'),
    filter: async (label, on) => { named('Filter').click(); const line = workbench.root.children.find(element => element.className === 'rb-se-popup').children[0].children.find(element => element.children[1]?.textContent === label); assert.ok(line, label); const [check] = line.children, was = [check.checked, check.disabled]; if (on !== undefined) { check.checked = on; check.listeners.get('change')(); } named('Filter').click(); await pause(); return was; } };
}

test('All has the value of a sum, the files, three actions, the configurations, Git and the texts in this order', async () => {
  const w = open('intellij', { runs: ['Commit Server', 'Other'], git: () => [{ kind: 'local', name: 'commit-fix', commit, repository: 'C:\\work' }, { kind: 'message', name: 'Commit the shelf', commit, repository: 'C:\\work' }],
    found: request => request.query === 'commit' ? [file('Commit.java', { recent: true }), { type: 'text', label: 'Notes.txt', description: 'Notes.txt:4', preview: 'a commit', external: false, line: 4 }] : [] });
  await w.show(); await w.type('commit');
  const texts = w.texts(), at = start => texts.findIndex(text => text.startsWith(start)); assert.equal(at('Commit.java'), 0, texts.join(' | '));
  assert.equal(at('Commit Server'), 4); assert.match(texts[4], /Debug\(Enter\) \/ Run\(Shift\+Enter\)$/u); assert.equal(at('a commit'), texts.length - 1); assert.deepEqual(texts.slice(-3, -1), ['commit-fix', 'Commit the shelf a1b2c3d4']);
  assert.ok(at('commit-fix') > 4 && !texts.some(text => text.startsWith('Other')));
  const [request] = w.asked.filter(item => item.query === 'commit'); assert.deepEqual([request.isBrief, request.withText, request.withRecent, request.recentFirst, request.withEndpoints, request.scope], [true, true, true, true, true, 'project']);
  assert.deepEqual(JSON.parse(JSON.stringify(w.gitAsked)), [{ op: 'searchEverywhere', text: 'commit', kinds: ['hash', 'local', 'remote', 'tag', 'message'] }]);
  // Neither a configuration nor a commit has a path or a link; an action has Assign Shortcut, a file its path.
  assert.deepEqual([w.part('rb-se-path').textContent, w.part('rb-se-link').hidden], ['src/demo/Commit.java', false]);
  await w.press('ArrowDown'); assert.equal(w.part('rb-se-link').textContent, 'Assign Shortcut Alt+Enter'); for (let step = 0; step < 3; step++) await w.press('ArrowDown'); assert.deepEqual([w.part('rb-se-path').textContent, w.part('rb-se-link').hidden], ['', true]);
  // A source that is cleared in the Filter is not asked.
  assert.deepEqual(await w.filter('Git', false), [true, false]); assert.equal(w.gitAsked.length, 1); assert.equal(w.texts().includes('commit-fix'), false); await w.filter('Run Configurations', false); assert.equal(w.texts().some(text => text.startsWith('Commit Server')), false);
  await w.filter('Recent Files', false); assert.deepEqual([w.asked.at(-1).withRecent, w.asked.at(-1).recentFirst], [false, false]); await w.filter('Text', false); assert.equal(w.asked.at(-1).withText, false);
  for (const name of ['Config keys', 'Non-indexable files', 'Top Hit']) assert.deepEqual(await w.filter(name), [true, true], name);
  await w.press('Escape');
});

test('a sum stands first and Enter copies its value; Enter on a configuration debugs it, on a branch the Log opens', async () => {
  const w = open('intellij', { runs: ['Shelf Server'], git: () => [{ kind: 'local', name: 'shelf-fix', commit, repository: 'C:\\other' }] });
  await w.show(); await w.type('12*3'); assert.equal(w.texts()[0], 'Result: 36'); assert.deepEqual([w.part('rb-se-path').textContent, w.part('rb-se-link').hidden], ['', true]); await w.press('Enter'); assert.deepEqual(w.copied, ['36']); assert.equal(w.box(), undefined);
  await w.show(); await w.type('12'); assert.equal(w.texts().some(text => text.startsWith('Result')), false);
  await w.type('shelf'); await w.pick('Shelf Server'); assert.deepEqual(JSON.parse(JSON.stringify(w.ran)), [{ sessionId: 'runs', rowId: '0', debug: true }]);
  await w.show(); await w.type('shelf'); await w.pick('shelf-fix'); assert.deepEqual(JSON.parse(JSON.stringify(w.shown)), [['show', { commit, root: 'C:\\other' }]]);
});

test('what only the libraries have is found there, and the next word begins in the project again', async () => {
  const library = { type: 'symbol', label: 'KeyTool', description: 'Symbol · sun.security', preview: '', external: true, kind: 'class', container: 'sun.security', module: '< 25 >' };
  const w = open('intellij', { found: request => request.query.startsWith('key') ? request.scope === 'all' ? [library] : [] : request.query === 'main' ? [file('Main.java')] : [] });
  await w.show({ tab: 'classes' }); await w.type('keytool'); assert.deepEqual(w.asked.slice(-2).map(item => item.scope), ['project', 'all']); assert.deepEqual(w.texts(), ['KeyTool of sun.security < 25 >']); assert.ok(w.rows()[0].classList.contains('rb-se-external'));
  await w.type('main'); assert.equal(w.asked.at(-1).scope, 'project'); assert.deepEqual(w.texts(), ['Main.java src/demo']);
  // Nowhere: the words and a way to look everywhere, which is gone when that is on.
  await w.type('nothing-at-all'); assert.deepEqual([w.part('rb-se-nothing').hidden, w.part('rb-se-widen').hidden], [false, false]); const before = w.asked.length; w.part('rb-se-widen').click(); await pause();
  assert.deepEqual(w.asked.slice(before).map(item => item.scope), ['all']); assert.deepEqual([w.part('rb-se-nothing').hidden, w.part('rb-se-widen').hidden], [false, true]);
  // The box of All follows, and what somebody has set stays.
  await w.press('Tab', { shiftKey: true }); assert.equal(w.box_().checked, true); w.box_().checked = false; w.box_().listeners.get('change')(); await pause(); const now = w.asked.length; await w.type('keytool'); assert.deepEqual(w.asked.slice(now).map(item => item.scope), ['project']);
  await w.press('Escape');
});

test('the Git tab is there when its setting is on, with a Filter and no Preview', async () => {
  const off = open('intellij'); await off.show(); assert.deepEqual(off.tabs(), ['All', 'Classes', 'Files', 'Symbols', 'Actions', 'Text']); await off.press('Escape');
  const w = open('intellij', { settings: { showGitTab: true }, git: request => request.kinds.includes('tag') ? [{ kind: 'tag', name: 'shelf-1.0', commit, repository: 'C:\\work' }] : [] });
  await w.show(); assert.deepEqual(w.tabs(), ['All', 'Classes', 'Files', 'Symbols', 'Actions', 'Git', 'Text']); w.find(element => element.className === 'rb-se-tab' && element.textContent === 'Git').click(); await pause();
  assert.equal(w.box().classList.contains('rb-se-short'), true); assert.deepEqual([w.named('Preview'), w.box_(), w.named('Open in Find Tool Window').disabled], [undefined, undefined, true]);
  await w.type('shelf'); assert.deepEqual(w.texts(), ['shelf-1.0']); assert.deepEqual([w.part('rb-se-path').textContent, w.part('rb-se-link').hidden], ['', true]); assert.equal(w.asked.some(item => item.query === 'shelf'), false);
  assert.deepEqual(await w.filter('Tag', false), [true, false]); assert.deepEqual([...w.gitAsked.at(-1).kinds], ['hash', 'local', 'remote', 'message']); assert.deepEqual([w.texts(), w.part('rb-se-nothing').hidden, w.part('rb-se-widen').hidden], [[], false, true]);
  await w.press('Escape');
});

test('without the text there is no Text tab, and a slip in an action is forgiven while its setting is on', async () => {
  const w = open('datagrip', { settings: { showText: false, recentFilesFirst: false } }); await w.show(); assert.deepEqual(w.tabs(), ['All', 'Database', 'Files', 'Code', 'Actions']);
  await w.type('zz'); assert.deepEqual([w.asked.at(-1).withText, w.asked.at(-1).recentFirst, w.asked.at(-1).withEndpoints], [false, false, false]); w.named('Filter').click();
  const lines = w.workbench.root.children.find(element => element.className === 'rb-se-popup').children[0].children.map(line => `${line.children[0].disabled ? '-' : ''}${line.children[1].textContent}`); assert.equal(lines.includes('Text'), false); assert.ok(lines.includes('-Endpoints') && lines.includes('-Run Configurations') && lines.includes('Calculator')); w.named('Filter').click();
  await w.press('Escape');
  for (const isOn of [true, false]) {
    const w = open('intellij', { settings: { typoTolerantActions: isOn } }); await w.show({ tab: 'actions' }); await w.type('cmomit'); assert.equal(w.texts().some(text => /^Commit/u.test(text)), isOn, w.texts().join(' | ')); await w.press('Escape');
  }
});

test('the rows of the quick sources wait for the slow ones only as long as the settings say', async () => {
  for (const [settings, early] of [[{ waitForAll: true, waitTimeout: 5000 }, false], [{ waitForAll: true, waitTimeout: 200 }, true], [{ waitForAll: false, waitTimeout: 5000 }, true]]) {
    let answer; const w = open('intellij', { settings, found: request => request.query === 'shelf' ? [file('Shelf.java'), file('Shelves.java')] : [], git: () => new Promise(resolve => { answer = resolve; }) });
    await w.show(); await w.type('shelf', 700); assert.equal(w.texts().includes('Shelf.java src/demo'), early, JSON.stringify(settings));
    // The chosen row stays the chosen one when the others come.
    if (early) await w.press('ArrowDown'); answer([{ kind: 'local', name: 'shelf-fix', commit, repository: 'C:\\work' }]); await pause(60); assert.ok(w.texts().includes('shelf-fix')); const chosen = w.rows().find(row => row.attributes.get('aria-selected') === 'true'); assert.equal(chosen.children.map(w.text).filter(Boolean).join(' '), early ? 'Shelves.java src/demo' : 'Shelf.java src/demo');
    await w.press('Escape');
  }
});

test('while the Java files are being read the window says so above its rows, unless that is off', async () => {
  for (const isOn of [true, false]) {
    let waiting = true; const w = open('intellij', { settings: { showNotifications: isOn }, found: () => ({ waiting, items: [] }) }); await w.show({ tab: 'classes' }); await w.type('shelf');
    assert.deepEqual([w.part('rb-se-note').hidden, /still being read/u.test(w.part('rb-se-note').textContent)], [!isOn, isOn]); assert.equal(w.asked.some(item => item.scope === 'all'), false, 'it does not look further before that'); waiting = false; await w.press('Escape');
  }
});

test('Shift twice goes to All from another tab, and on All takes in all places or leaves them out', async () => {
  const w = open('intellij', { found: request => request.query === 'shelf' ? [file('Shelf.java')] : [] }), tab = () => w.find(element => element.className === 'rb-se-tab' && element.attributes.get('aria-selected') === 'true')?.textContent;
  const twice = async () => { await w.press('Shift'); await w.press('Shift'); await pause(); };
  await w.show({ tab: 'classes' }); await w.type('shelf'); assert.equal(tab(), 'Classes'); await w.press('Shift'); assert.equal(tab(), 'Classes', 'once is nothing'); await pause(600);
  await twice(); assert.equal(tab(), 'All'); assert.equal(w.named('Search Everywhere query').value, 'shelf', 'the text stays'); assert.equal(w.box_().checked, false);
  // The second Shift of a pair does not begin the next one, and a key that is held down repeats.
  await w.press('Shift'); assert.equal(w.box_().checked, false); await w.press('Shift'); await pause(); assert.equal(w.box_().checked, true); assert.equal(w.asked.at(-1).scope, 'all'); await pause(600);
  await w.press('Shift'); await w.press('Shift', { repeat: true }); assert.equal(w.box_().checked, true); await pause(600); await twice(); assert.equal(w.box_().checked, false); await w.press('Escape');
});

test('nothing found on a tab leads to Find in Files with the text, All has only the way to all places', async () => {
  const asked = [], w = open('intellij', { extra: { 'rocketbrain.desktop.findInFilesDialog': request => { asked.push(request); } } }), links = () => w.box() && ['Set scope to all places', 'Use Find in Files (Ctrl+Shift+F)'].map(label => w.find(element => element.className === 'rb-se-widen' && element.textContent === label)).map(link => !link.hidden);
  await w.show(); await w.type('no-such'); await pause(); assert.equal(links()[1], false);
  await w.press('Escape'); await w.show({ tab: 'files' }); await w.type(' no-such '); await pause(); assert.equal(links()[1], true);
  w.find(element => element.className === 'rb-se-widen' && /Find in Files/u.test(element.textContent)).listeners.get('click')(); await pause(60); assert.deepEqual(JSON.parse(JSON.stringify(asked)), [{ text: 'no-such' }]); assert.equal(w.box(), undefined);
});
