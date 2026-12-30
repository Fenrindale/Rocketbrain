'use strict';

// Find Action (searchActions in desktop/workbench/rocketbrainSearchEverywhere.ts) against the main menu of the same window: each row that is
// on there is found with its menu and its key and runs what the menu runs, and no other row says that it is on.
const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const title = value => String((typeof value === 'string' ? value : value?.value) ?? '').replace(/&&/gu, '');
/** The rows the main menu shows in a window, by label and menu, with what each runs or nothing when it is off. */
function menuRows(workbench) {
  const context = { getValue: key => workbench.contextValue(key) }, holds = condition => !condition || condition.evaluate(context), rows = new Map();
  const runs = id => Boolean(workbench.commandRegistry.getCommand(id) || workbench.menuRegistry.getCommand(id));
  const walk = (menu, path) => { for (const item of workbench.menuRegistry.getMenuItems(menu)) {
    const label = title(item.command ? item.command.title : item.title); if (!label || !holds(item.when)) continue;
    if (!item.command) { if (item.submenu !== undefined && path.length < 7) walk(item.submenu, [...path, label]); continue; }
    if (path.length) { const key = `${label} ~ ${path.join(' | ')}`, on = holds(item.command.precondition) && runs(item.command.id); if (!rows.get(key)) rows.set(key, on ? item.command.id : ''); }
  } };
  walk('main', []); return rows;
}
/** Find Action of a window: `ask` types a text and gives the rows of the menus. */
async function findAction(workbench) {
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'actions' });
  const under = element => element.children.flatMap(child => [child, ...under(child)]), box = workbench.root.querySelector('.rb-se'), all = name => under(box).filter(element => typeof element.className === 'string' && element.className.split(' ').includes(name));
  const words = element => element.textContent ?? element.children.map(words).join(''), field = under(box).find(element => element.attributes.get('aria-label') === 'Search Everywhere query'), check = all('rb-se-check-tool')[0].children[0];
  const ask = async (text, withOff = false) => {
    field.value = text; check.checked = withOff; check.listeners.get('change')(); await new Promise(resolve => setTimeout(resolve, 1)); await new Promise(resolve => setTimeout(resolve, 1));
    return all('rb-se-row').map(row => ({ label: words(row.children.find(part => part.className === 'rb-se-name')), key: row.children.find(part => part.className === 'rb-se-key')?.textContent, menu: row.children.find(part => part.className === 'rb-se-right')?.textContent, on: !row.classList.contains('rb-se-off') }))
      .filter(row => row.menu && row.menu !== 'Settings');
  };
  const press = key => box.listeners.get('keydown')({ key, ctrlKey: false, altKey: false, shiftKey: false, preventDefault() {}, stopPropagation() {} });
  return { ask, press };
}
const window_ = (mode, more = {}) => createWorkbench(mode, false, 1, [], { externalCommands: { 'rocketbrain.searchEverywhere.closeSession': () => {}, ...more } });

test('the external tools are found in both modes, also where no main menu has them', async () => {
  const value = [{ id: 'say1', name: 'Say it aloud', group: 'Mine', program: 'node' }, { id: 'off2', name: 'Say it off', group: 'Mine', program: 'node', enabled: false }];
  for (const [mode, menu] of [['intellij', 'Tools | Mine'], ['datagrip', 'External Tools | Mine']]) {
    const ran = [], configurationService = { keys: () => ({ default: [] }), inspect: key => key === 'rocketbrain.externalTools' ? { value, userValue: value } : {}, getValue: () => undefined, onDidChangeConfiguration: () => ({ dispose() {} }) };
    const workbench = createWorkbench(mode, false, 1, [], { configurationService, externalCommands: { 'rocketbrain.searchEverywhere.closeSession': () => {}, 'rocketbrain.externalTools.run': (...args) => { ran.push(args); } } });
    const { ask, press } = await findAction(workbench); assert.deepEqual((await ask('Say it')).map(row => [row.label, row.menu, row.on]), [['Say it aloud', menu, true]], mode);
    press('Enter'); await new Promise(resolve => setTimeout(resolve, 5)); assert.deepEqual(ran.map(args => args.filter(arg => typeof arg === 'string')), [['say1']], mode);
  }
});

for (const [mode, git] of [['intellij', false], ['intellij', true], ['datagrip', false], ['datagrip', true]]) {
  test(`every row that is on in the main menu is found, and no other one is on: ${mode}${git ? ' with a Git repository' : ''}`, async () => {
    const workbench = window_(mode); if (git) workbench.updateContext('gitOpenRepositoryCount', 1);
    const rows = menuRows(workbench), on = [...rows].filter(([, command]) => command).map(([key]) => key), { ask } = await findAction(workbench), missing = [], pretended = new Set();
    assert.ok(on.length > 150, `the menu has ${on.length} rows that are on`);
    for (const key of on) {
      const label = key.split(' ~ ')[0], found = await ask(label); if (!found.some(row => row.on && `${row.label} ~ ${row.menu}` === key)) missing.push(key);
      for (const row of found) if (!rows.get(`${row.label} ~ ${row.menu}`)) pretended.add(`${row.label} ~ ${row.menu}`);
    }
    assert.deepEqual(missing, []);
    // What the original has no row for (searchOwnRows) is found besides.
    assert.deepEqual([...pretended].filter(key => !/^(?:Java Tools|Check React Props|Build and Index Mixed JVM Sources|Restart Java Engine) ~ /u.test(key)), []);
  });
}

test('a row whose command only the menu knows runs that command, from the menu it stands in', async () => {
  const ran = [], commands = { 'rocketbrain.recovery.repairIde': () => { ran.push('repair'); }, 'rocketbrain.recovery.invalidateCaches': () => { ran.push('invalidate'); } };
  const workbench = window_('intellij', commands), rows = menuRows(workbench);
  for (const [text, menu] of [['Repair IDE', 'File'], ['Invalidate Caches…', 'File'], ['Close Project', 'File'], ['Edit Configurations…', 'Run'], ['Import Settings…', 'File | Manage IDE Settings']]) {
    const { ask, press } = await findAction(workbench), found = (await ask(text)).filter(row => row.label === text);
    assert.deepEqual(found.map(row => [row.menu, row.on]), [[menu, true]], text); assert.ok(rows.get(`${text} ~ ${menu}`), text);
    if (/^Repair|^Invalidate/u.test(text)) { press('Enter'); await new Promise(resolve => setTimeout(resolve, 10)); } else press('Escape');
  }
  assert.deepEqual(ran, ['repair', 'invalidate']);
});

test('a row the menu shows switched off, or does not show, is off and only there with Include disabled actions', async () => {
  const workbench = window_('datagrip'), one = await findAction(workbench), off = [...menuRows(workbench)].filter(([, command]) => !command).map(([key]) => key);
  assert.ok(off.includes('Keyboard Shortcuts PDF ~ Help'));
  assert.deepEqual((await one.ask('keyboard shortcuts pdf')), []); assert.deepEqual((await one.ask('keyboard shortcuts pdf', true)).map(row => [row.menu, row.on]), [['Help', false]]);
  // Without a repository the menu has VCS in the place of Git.
  assert.deepEqual((await one.ask('commit file')), []); assert.deepEqual((await one.ask('commit file', true)).map(row => [row.menu, row.on]), [['Git | Current File', false]]);
  one.press('Escape');
  // The keys stand beside the labels as the originals showed them.
  const two = await findAction(workbench); assert.equal((await two.ask('recent files')).find(row => row.label === 'Recent Files').key, 'Ctrl+E');
});
