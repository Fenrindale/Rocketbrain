'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const name = 'PointerKeyWitness.txt';
const contents = Array.from({ length: 8 }, (_, index) => `${index + 1}abcdefghijklmnop`);

function seedEditorInput(project) {
  fs.writeFileSync(path.join(project, name), contents.join('\n') + '\n', { flag: 'wx' });
}

async function exerciseEditorInput(page, mode, step) {
  const part = page.locator('[id="workbench.parts.editor"]');
  const picker = page.locator('.quick-input-widget:visible').first();
  const activeEditor = part.locator('.monaco-editor:visible').first();
  const visibleLines = activeEditor.locator('.view-lines .view-line:visible');
  const cursors = activeEditor.locator('.cursors-layer .cursor');
  const status = page.locator('[id="workbench.parts.statusbar"]');
  const firstTab = part.getByRole('tab', { name: new RegExp(name.replace('.', '\\.')), selected: true }).first();

  await page.keyboard.press('Escape');
  if (await visibleLines.first().isVisible()) await visibleLines.first().click({ timeout: 5000 });
  await page.keyboard.press('Control+Shift+n');
  await picker.locator('input').fill(name, { timeout: 10000 });
  await picker.getByText(name, { exact: true }).first().click({ timeout: 10000 });
  await firstTab.waitFor({ timeout: 10000 });

  async function point(row, column) {
    return visibleLines.nth(row - 1).evaluate((line, offset) => {
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      for (let token = walker.nextNode(); token; token = walker.nextNode()) {
        if (offset >= token.length) {
          offset -= token.length;
          continue;
        }
        const range = document.createRange();
        range.setStart(token, offset);
        range.setEnd(token, offset + 1);
        const box = range.getBoundingClientRect();
        return { x: box.x + box.width * 0.18, y: box.y + box.height / 2 };
      }
      throw Error('The pointer witness column does not exist.');
    }, column - 1);
  }
  async function click(row, column, button = 'left') {
    const { x, y } = await point(row, column);
    await page.mouse.click(x, y, { button });
  }
  async function drag(keys, start, end) {
    const from = await point(...start);
    const to = await point(...end);
    for (const key of keys) await page.keyboard.down(key);
    try {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 7 });
      await page.mouse.up();
    } finally {
      for (const key of [...keys].reverse()) await page.keyboard.up(key);
    }
  }
  async function count(expected) {
    const indicator = expected > 1 ?
      status.getByText(new RegExp(`^${expected} selections\\b`, 'i')).first() :
      status.getByText(/^Ln \d+, Col /).first();
    await indicator.waitFor({ timeout: 6000 });
    assert.equal(await cursors.count(), expected);
  }
  async function exactLines(expected) {
    await page.waitForFunction(expected => {
      const view = document.querySelector('[id="workbench.parts.editor"] .monaco-editor .view-lines');
      const actual = [...view.querySelectorAll('.view-line')].slice(0, expected.length).map(line => line.textContent);
      return actual.length === expected.length && actual.every((line, index) => line === expected[index]);
    }, expected, { timeout: 6000 });
  }
  async function assertReplacement(edits) {
    const expected = contents.map((line, index) => {
      const selection = edits.find(([row]) => row === index + 1);
      if (!selection) return line;
      const [, start, end] = selection;
      return line.slice(0, start - 1) + 'Z' + line.slice(end - 1);
    });
    await page.keyboard.type('Z');
    await exactLines(expected);
    await page.keyboard.press('Control+z');
    await exactLines(contents);
  }

  await click(3, 5);
  await page.keyboard.down('Alt');
  await page.keyboard.down('Shift');
  try {
    await click(5, 7);
    await count(2);
    await click(5, 7);
    await count(1);
  } finally {
    await page.keyboard.up('Shift');
    await page.keyboard.up('Alt');
  }
  step(mode + ' editor → Alt+Shift+Click', 'Added and removed a distinct caret at the same physical position.');

  for (const [key, extra, direction] of [['ArrowUp', 2, 'Up'], ['ArrowDown', 4, 'Down']]) {
    await click(3, 5);
    await page.keyboard.press('Control');
    await page.keyboard.down('Control');
    try {
      await page.keyboard.press(key);
    } finally {
      await page.keyboard.up('Control');
    }
    await count(2);
    await assertReplacement([[3, 5, 5], [extra, 5, 5]]);
    step(mode + ' editor → Double Ctrl + ' + direction, 'Cloned a caret at the same column and a typed character appeared on both lines.');
  }

  await click(2, 4);
  await page.keyboard.down('Alt');
  await page.keyboard.down('Shift');
  try {
    await click(4, 7, 'middle');
  } finally {
    await page.keyboard.up('Shift');
    await page.keyboard.up('Alt');
  }
  await assertReplacement([[2, 4, 7], [3, 4, 7], [4, 4, 7]]);
  step(mode + ' editor → Alt+Shift+Middle-Click', 'Selected the rectangle between the caret and the clicked cell on three source lines.');

  await drag(['Alt'], [2, 4], [4, 7]);
  await assertReplacement([[2, 4, 7], [3, 4, 7], [4, 4, 7]]);
  step(mode + ' editor → Alt+Drag', 'Selected only a rectangle spanning three lines and restored it after a typed change.');

  await drag(['Alt'], [2, 4], [4, 7]);
  await drag(['Control', 'Alt', 'Shift'], [6, 9], [8, 12]);
  await assertReplacement([[2, 4, 7], [3, 4, 7], [4, 4, 7], [6, 9, 12], [7, 9, 12], [8, 9, 12]]);
  step(mode + ' editor → Ctrl+Alt+Shift+Drag', 'Added a second disjoint rectangle while preserving the first rectangle.');
  if (mode === 'Java') {
    await click(3, 5);
    await page.keyboard.press('F11');
    await click(1, 5);
    await page.keyboard.press('Alt+Digit2');
    const sidebar = page.locator('[id="workbench.parts.sidebar"]');
    const mark = sidebar.getByText(/PointerKeyWitness\.txt:3$/).first();
    await mark.click({ timeout: 10000 });
    await status.getByText(/^Ln 3, Col /).first().waitFor({ timeout: 6000 });
    step('Java workspace → Alt+2', 'Opened the dedicated Bookmarks tool window and selected the marker on line three.');
    await click(3, 5);
    await page.keyboard.press('F11');
    await page.keyboard.press('Alt+Digit1');
    await click(3, 5);
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+F4');
  await firstTab.waitFor({ state: 'hidden', timeout: 10000 });
}

module.exports = { seedEditorInput, exerciseEditorInput };
