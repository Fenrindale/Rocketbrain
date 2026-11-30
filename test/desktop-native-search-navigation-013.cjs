'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { placeCursor } = require('./desktop-native-declaration-usage.cjs');

const keymapRows = {
  Java: {
    'Ctrl+E': 'I006', 'Alt+Right': 'I116', 'Alt+Left': 'I117', 'Ctrl+Alt+Down': 'I127', 'Ctrl+Alt+Up': 'I128',
    F3: 'I130', 'Shift+F3': 'I131', 'Ctrl+R': 'I132', 'Shift+Escape': 'I199', 'Alt+F12': 'I206'
  },
  Database: {
    'Ctrl+E': 'D005', 'Alt+Right': 'D113', 'Alt+Left': 'D114', 'Ctrl+Alt+Down': 'D123', 'Ctrl+Alt+Up': 'D124',
    F3: 'D126', 'Shift+F3': 'D127', 'Ctrl+R': 'D128', 'Shift+Escape': 'D186', 'Alt+F12': 'D194'
  }
};
const mainFile = 'common-search-navigation-013.txt';
const siblingFile = 'common-search-sibling-013.txt';
const findTerm = 'rb_document_find_013';
const searchTerm = 'rb_workspace_hits_013';
const replaceTerm = 'rb_replace_before_013';
const replaced = 'rb_replace_after_013';
const mainHeader = 'Rocketbrain search fixture';
const siblingHeader = 'Rocketbrain sibling fixture';
const firstResult = searchTerm + ' first_hit_013';
const secondResult = searchTerm + ' second_hit_013';
const source = [mainHeader, `${findTerm} document_first_013`, `${findTerm} document_second_013`,
  `${findTerm} document_third_013`, replaceTerm, firstResult, secondResult, ''].join('\n');
const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const picker = page => page.locator('.quick-input-widget:visible').first();
const tab = (page, name, selected) => editor(page).getByRole('tab', {
  name: new RegExp(name.replace('.', '\\.')), ...(selected === undefined ? {} : { selected })
}).first();
const visible = locator => locator.first().waitFor({ timeout: 10000 });
const hidden = locator => locator.first().waitFor({ state: 'hidden', timeout: 10000 });

function seedSearchNavigation(project) {
  fs.writeFileSync(path.join(project, mainFile), source, { flag: 'wx' });
  fs.writeFileSync(path.join(project, siblingFile), siblingHeader + '\n', { flag: 'wx' });
}

async function openFile(page, name) {
  await page.keyboard.press('Control+Shift+n');
  await picker(page).locator('input').first().fill(name, { timeout: 10000 });
  await picker(page).getByText(name, { exact: true }).first().click({ timeout: 10000 });
  await hidden(picker(page));
  await visible(tab(page, name, true));
  // Keep the preview open while adding the adjacent file.
  const opened = tab(page, name, true);
  if (await opened.evaluate(node => node.classList.contains('preview'))) await opened.dblclick();
}

async function exerciseTabs(page, record) {
  await openFile(page, mainFile);
  await openFile(page, siblingFile);
  await visible(tab(page, mainFile));
  await placeCursor(page, siblingHeader, 0);

  await page.keyboard.press('Control+e');
  await picker(page).locator('.quick-input-title').getByText('Rocketbrain · Recent Files', { exact: true }).waitFor({ timeout: 10000 });
  await picker(page).getByText(mainFile, { exact: true }).first().click({ timeout: 10000 });
  await hidden(picker(page));
  await visible(tab(page, mainFile, true));
  record('editor', 'Ctrl+E', 'Opened the Recent Files list and activated the exact previously opened fixture.');

  const tabs = editor(page).getByRole('tab').filter({ visible: true });
  const stack = await tabs.evaluateAll((items, names) => items.map(item => (item.getAttribute('aria-label') || item.textContent)
    .includes(names[0]) ? 0 : (item.getAttribute('aria-label') || item.textContent).includes(names[1]) ? 1 : -1),
  [mainFile, siblingFile]);
  const first = stack.indexOf(0), second = stack.indexOf(1);
  assert.equal(Math.abs(first - second), 1, 'The editor fixtures are adjacent in the same tab list.');
  const [left, right] = first < second ? [mainFile, siblingFile] : [siblingFile, mainFile];
  await tab(page, left).click({ timeout: 10000 });
  await page.keyboard.press('Alt+ArrowRight');
  await visible(tab(page, right, true));
  record('editor tabs', 'Alt+Right', 'Selected the adjacent tab on the right.');
  await page.keyboard.press('Alt+ArrowLeft');
  await visible(tab(page, left, true));
  record('editor tabs', 'Alt+Left', 'Returned to the adjacent tab on the left.');
  await tab(page, mainFile).click({ timeout: 10000 });
}

async function exerciseDocumentFind(page, record) {
  await placeCursor(page, mainHeader, 0);
  await page.keyboard.press('Control+f');
  const widget = editor(page).locator('.find-widget:visible').first();
  const findInput = widget.locator('.monaco-findInput input, .monaco-findInput textarea').first();
  await findInput.fill(findTerm, { timeout: 10000 });
  await visible(widget.getByText(/^[?1-3] of 3$/));
  const first = widget.getByText('1 of 3', { exact: true });
  for (let attempt = 0; attempt < 3 && !await first.isVisible(); attempt++) {
    await widget.getByRole('button', { name: /^Next Match\b/ }).click({ timeout: 10000 });
  }
  await visible(first);
  await findInput.focus();
  await page.keyboard.press('F3');
  await visible(widget.getByText('2 of 3', { exact: true }));
  record('editor Find', 'F3', 'Advanced from the first to the second of three document matches.');
  await page.keyboard.press('Shift+F3');
  await visible(first);
  record('editor Find', 'Shift+F3', 'Returned from the second to the first document match.');
  await page.keyboard.press('Escape');
  await hidden(widget);

  await placeCursor(page, replaceTerm, 0);
  await page.keyboard.press('Control+r');
  await findInput.fill(replaceTerm, { timeout: 10000 });
  await widget.getByPlaceholder('Replace', { exact: true }).fill(replaced, { timeout: 10000 });
  await visible(widget.getByText(/^[?1] of 1$/));
  await widget.getByRole('button', { name: /^Replace All\b/ }).click({ timeout: 10000 });
  await visible(lines(page).getByText(replaced, { exact: true }));
  await page.keyboard.press('Escape');
  await hidden(widget);
  await placeCursor(page, replaced, 0);
  await page.keyboard.press('Control+z');
  await visible(lines(page).getByText(replaceTerm, { exact: true }));
  record('editor', 'Ctrl+R', 'Opened Replace, changed the exact owned occurrence and restored it with Undo.');
}

async function exerciseSearchTool(page, record) {
  await placeCursor(page, mainHeader, 0);
  await page.keyboard.press('Control+Shift+f');
  const search = page.locator('.search-view:visible').first();
  const input = search.locator('.search-widget textarea:visible, .search-widget input[type="text"]:visible').first();
  await input.fill(searchTerm, { timeout: 10000 });
  await page.keyboard.press('Enter');
  const file = search.locator('.monaco-list-row').filter({ hasText: mainFile }).first();
  await visible(file);
  const match = token => search.locator('.monaco-list-row').filter({ hasText: token }).first();
  const first = match('first_hit_013'), second = match('second_hit_013');
  if (await file.getAttribute('aria-expanded') === 'false') await file.locator('.monaco-tl-twistie').first().click({ timeout: 10000 });
  await visible(first);
  await visible(second);
  await first.click({ timeout: 10000 });
  const selected = token => search.locator('.monaco-list-row[aria-selected="true"]').filter({ hasText: token });
  await visible(selected('first_hit_013'));
  await input.focus();
  await page.keyboard.press('Control+Alt+ArrowDown');
  await visible(selected('second_hit_013'));
  record('Search results', 'Ctrl+Alt+Down', 'Selected the next exact file match in the Search tool window.');
  await page.keyboard.press('Control+Alt+ArrowUp');
  await visible(selected('first_hit_013'));
  record('Search results', 'Ctrl+Alt+Up', 'Selected the previous exact file match in the same Search view.');

  await first.click({ timeout: 10000 });
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('.search-view')), undefined, { timeout: 10000 });
  await page.keyboard.press('Shift+Escape');
  await hidden(search);
  await visible(tab(page, mainFile, true));
  record('Search tool window', 'Shift+Escape', 'Hid the focused Search tool while the selected file stayed open.');
}

async function exerciseTerminal(page, record) {
  const terminal = page.locator('[id="workbench.parts.panel"] .integrated-terminal .xterm:visible').first();
  const terminalInput = terminal.locator('textarea.xterm-helper-textarea');
  if (await terminal.isVisible()) {
    await terminalInput.focus({ timeout: 10000 });
    await page.keyboard.press('Alt+F12');
    await hidden(terminal);
  }
  await placeCursor(page, mainHeader, 0);
  await page.keyboard.press('Alt+F12');
  await visible(terminal);
  await visible(tab(page, mainFile, true));
  await terminalInput.focus({ timeout: 10000 });
  await page.keyboard.press('Alt+F12');
  await hidden(terminal);
  await visible(tab(page, mainFile, true));
  record('tool windows', 'Alt+F12', 'Opened the actual integrated Terminal panel and hid it again without changing the active editor.');
}

async function exerciseSearchNavigation(page, mode, step) {
  assert.ok(keymapRows[mode], 'Select the Java or Database workspace lane.');
  const record = (area, key, result) => step(`${mode} ${area} → ${key}`, result);
  await exerciseTabs(page, record);
  await exerciseDocumentFind(page, record);
  await exerciseSearchTool(page, record);
  await exerciseTerminal(page, record);
}

module.exports = { seedSearchNavigation, exerciseSearchNavigation, keymapRows };
