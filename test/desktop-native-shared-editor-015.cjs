'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const primaryMarker = 'rb_stock_editor_save_primary';
const secondMarker = 'rb_stock_editor_save_second';
const words = 'alpha beta gamma';
const timeout = 10000;
const modeFiles = {
  Java: {
    primary: { name: 'SharedEditorKeysJava.java', lines: [
      'class SharedEditorKeysJava {',
      '    String previous = "before stock editor key";',
      '    String current = "' + words + '";',
      '    String following = "after stock editor key";',
      '    // ' + primaryMarker,
      '}', ''
    ] },
    second: { name: 'SharedEditorKeysJavaSecond.java', lines: [
      'class SharedEditorKeysJavaSecond {',
      '    // ' + secondMarker,
      '}', ''
    ] },
    lineComment: '//'
  },
  Database: {
    primary: { name: 'shared-editor-keys-database.sql', lines: [
      'SELECT 0 AS rb_stock_editor_anchor;',
      "  SELECT 'before stock editor key' AS rb_before;",
      "  SELECT '" + words + "' AS rb_current;",
      "  SELECT 'after stock editor key' AS rb_after;",
      '-- ' + primaryMarker,
      ''
    ] },
    second: { name: 'shared-editor-keys-database-second.sql', lines: [
      'SELECT 0 AS rb_stock_editor_second_anchor;',
      '-- ' + secondMarker,
      ''
    ] },
    lineComment: '--'
  }
};

const keymapRows = {
  Java: {
    'Ctrl+S': 'I027', 'Ctrl+Shift+Z': 'I029', Tab: 'I030', 'Shift+Tab': 'I031',
    'Ctrl+Left': 'I043', 'Ctrl+Right': 'I044', 'Ctrl+A': 'I058',
    'Ctrl+Shift+Left': 'I061', 'Ctrl+Shift+Right': 'I062', 'Shift+Home': 'I063',
    'Shift+Up': 'I065', 'Shift+Down': 'I066', 'Ctrl+Shift+Home': 'I073', 'Ctrl+Shift+End': 'I074',
    'Ctrl+/': 'I107', 'Ctrl+Shift+/': 'I108'
  },
  Database: {
    'Ctrl+S': 'D024', 'Ctrl+Z': 'D025', 'Ctrl+Shift+Z': 'D026', Tab: 'D027', 'Shift+Tab': 'D028',
    'Shift+Enter': 'D030', 'Ctrl+Alt+Enter': 'D031', 'Ctrl+Y': 'D032', 'Ctrl+Shift+J': 'D033',
    'Ctrl+D': 'D034', 'Ctrl+Shift+U': 'D035', 'Ctrl+Left': 'D040', 'Ctrl+Right': 'D041', 'Ctrl+A': 'D055',
    'Ctrl+Shift+Left': 'D058', 'Ctrl+Shift+Right': 'D059', 'Shift+Home': 'D060', 'Shift+End': 'D061',
    'Shift+Up': 'D062', 'Shift+Down': 'D063', 'Ctrl+Shift+Home': 'D070', 'Ctrl+Shift+End': 'D071',
    'Alt+Shift+Up': 'D102', 'Alt+Shift+Down': 'D103', 'Ctrl+/': 'D104', 'Ctrl+Shift+/': 'D105'
  }
};
const label = (mode, key) => `${mode} stock editor → ${key}`;
const proofLabels = Object.fromEntries(Object.entries(keymapRows).flatMap(([mode, rows]) =>
  Object.entries(rows).map(([key, id]) => [id, label(mode, key)])));
const part = (page, name) => page.locator(`[id="workbench.parts.${name}"]`);
const picker = page => page.locator('.quick-input-widget:visible').first();

function seedSharedEditorKeys(project) {
  for (const { primary, second } of Object.values(modeFiles)) {
    for (const file of [primary, second]) {
      fs.writeFileSync(path.join(project, file.name), file.lines.join('\n'), { flag: 'wx' });
    }
  }
}

function position(page, row, column, selected = 0) {
  const text = `Ln ${row}, Col ${column}` + (selected ? ` (${selected} selected)` : '');
  return part(page, 'statusbar').getByText(text, { exact: true }).first().waitFor({ timeout });
}

async function goTo(page, row, column) {
  await page.keyboard.press('Control+g');
  await picker(page).locator('input').first().waitFor({ timeout });
  await page.keyboard.insertText(`${row}:${column}`);
  await page.keyboard.press('Enter');
  await picker(page).waitFor({ state: 'hidden', timeout });
  await part(page, 'editor').locator('.monaco-editor.focused:visible').first().waitFor({ timeout });
  await position(page, row, column);
}

async function expectRows(page, rows, trim = false) {
  await page.waitForFunction(({ rows, trim }) => {
    const editor = document.querySelector('[id="workbench.parts.editor"] .monaco-editor.focused .view-lines');
    const rendered = Array.from(editor?.querySelectorAll('.view-line') || [], node => ({
      text: node.textContent.replaceAll('\u00a0', ' '), bounds: node.getBoundingClientRect()
    })).filter(item => item.bounds.height > 0).sort((a, b) => a.bounds.top - b.bounds.top)
      .map(item => trim ? item.text.trim() : item.text);
    return rendered.some((_, start) => rows.every((row, index) => rendered[start + index] === row));
  }, { rows, trim }, { timeout });
}

function offsetAt(lines, row, column) {
  return lines.slice(0, row - 1).reduce((total, text) => total + text.length + 1, 0) + column - 1;
}

async function witnessCaretAndSelection(page, mode, lines, row, record) {
  const text = lines[row - 1];
  const wordStart = text.indexOf('beta') + 1;
  const wordEnd = wordStart + 'beta'.length;
  const column = wordStart + 2;
  const anchor = offsetAt(lines, row, column);
  const selectedTo = (targetRow, targetColumn) => position(page, targetRow, targetColumn,
    Math.abs(offsetAt(lines, targetRow, targetColumn) - anchor));
  for (const [direction, target] of [['Left', wordStart], ['Right', wordEnd]]) {
    await goTo(page, row, column);
    await page.keyboard.press('Control+Arrow' + direction);
    await position(page, row, target);
    record('Ctrl+' + direction, `Moved from inside beta to its exact ${direction === 'Left' ? 'start' : 'end'} column.`);
    await goTo(page, row, column);
    await page.keyboard.press('Control+Shift+Arrow' + direction);
    await selectedTo(row, target);
    record('Ctrl+Shift+' + direction, `Extended the selection to column ${target}, with exactly two characters selected.`);
  }

  await goTo(page, row, column);
  const firstCode = text.length - text.trimStart().length + 1;
  await page.keyboard.press('Shift+Home');
  await selectedTo(row, firstCode);
  await page.keyboard.press('Shift+Home');
  await selectedTo(row, 1);
  record('Shift+Home', 'Extended from the original caret to the first code column and then to column one.');
  if (mode === 'Database') {
    await goTo(page, row, column);
    await page.keyboard.press('Shift+End');
    await selectedTo(row, text.length + 1);
    record('Shift+End', 'Selected the exact suffix of the SQL line through its final column.');
  }

  for (const [direction, targetRow] of [['Up', row - 1], ['Down', row + 1]]) {
    await goTo(page, row, column);
    await page.keyboard.press('Shift+Arrow' + direction);
    await selectedTo(targetRow, column);
    record('Shift+' + direction, 'Preserved the column and selected the exact text through the neighboring line.');
  }
  for (const [key, targetRow] of [['Home', 1], ['End', lines.length]]) {
    await goTo(page, row, column);
    await page.keyboard.press('Control+Shift+' + key);
    await selectedTo(targetRow, 1);
    record('Ctrl+Shift+' + key, `Selected from the original caret through document ${key === 'Home' ? 'start' : 'end'}.`);
  }
  await goTo(page, row, column);
  await page.keyboard.press('Control+a');
  await position(page, lines.length, 1, lines.join('\n').length);
  record('Ctrl+A', 'Selected all fixture characters through the trailing newline, confirmed by the exact status count.');
}

async function witnessIndentAndComments(page, fixture, row, record) {
  const lines = fixture.primary.lines;
  const [before, text, after, sentinel] = lines.slice(row - 2, row + 2);
  const indent = /^ */.exec(text)[0];
  const textStart = indent.length + 1;
  const restore = () => expectRows(page, [before, text, after, sentinel]);

  await goTo(page, row, 1);
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+End');
  await position(page, row + 1, after.length + 1, text.length + 1 + after.length);
  await page.keyboard.press('Tab');
  await page.waitForFunction(({ before, text, after, sentinel }) => {
    const editor = document.querySelector('[id="workbench.parts.editor"] .monaco-editor.focused .view-lines');
    const rendered = Array.from(editor?.querySelectorAll('.view-line') || [], node => node.textContent.replaceAll('\u00a0', ' '));
    const index = rendered.indexOf(before);
    if (index < 0 || rendered[index + 3] !== sentinel) return false;
    const first = rendered[index + 1] || '', second = rendered[index + 2] || '';
    const padding = ' '.repeat(Math.max(0, first.length - text.length));
    return padding.length > 0 && first === padding + text && second === padding + after;
  }, { before, text, after, sentinel }, { timeout });
  record('Tab', 'Increased indentation on exactly the two selected lines by the same amount.');
  await page.keyboard.press('Shift+Tab');
  await restore();
  record('Shift+Tab', 'Outdented both selected lines and exactly recovered their original text and indentation.');

  await goTo(page, row, textStart);
  await page.keyboard.press('Control+Slash');
  await expectRows(page, [before, indent + fixture.lineComment + ' ' + text.trimStart(), after, sentinel]);
  await page.keyboard.press('Control+Slash');
  await restore();
  record('Ctrl+/', `Toggled the ${fixture.lineComment} line comment on the current source line twice and restored it exactly.`);

  await goTo(page, row, textStart);
  await page.keyboard.press('Shift+End');
  await position(page, row, text.length + 1, text.trimStart().length);
  await page.keyboard.press('Control+Shift+Slash');
  await expectRows(page, [before, indent + '/* ' + text.trimStart() + ' */', after, sentinel]);
  await page.keyboard.press('Control+Shift+Slash');
  await restore();
  record('Ctrl+Shift+/', 'Wrapped the exact selected code in a block comment and removed both markers with the same key.');
}

async function witnessUndoRedo(page, mode, lines, row, record) {
  const [before, text, after] = lines.slice(row - 2, row + 1);
  const changed = text.replace(words, 'alpha revised_beta gamma');
  const column = text.indexOf('beta') + 1;
  const restored = () => expectRows(page, [before, text, after]);
  const edited = () => expectRows(page, [before, changed, after]);
  await goTo(page, row, column);
  await page.keyboard.insertText('revised_');
  await edited();
  await page.keyboard.press('Control+z');
  await restored();
  if (mode === 'Database') record('Ctrl+Z', 'Reversed the exact inserted SQL text and recovered the original line.');
  await page.keyboard.press('Control+Shift+z');
  await edited();
  record('Ctrl+Shift+Z', 'Reapplied the exact previously undone text.');
  await page.keyboard.press('Control+z');
  await restored();
}

async function witnessDatabaseLines(page, lines, row, record) {
  const [before, text, after, sentinel] = lines.slice(row - 2, row + 2);
  const base = [before, text, after, sentinel];
  const edits = [
    ['Shift+Enter', 'Shift+Enter', [before, text, '', after], 'Inserted a blank line below the current SQL statement.'],
    ['Ctrl+Alt+Enter', 'Control+Alt+Enter', [before, '', text, after], 'Inserted a blank line above the current SQL statement.'],
    ['Ctrl+Y', 'Control+y', [before, after, sentinel], 'Deleted the current SQL line and kept its neighbors.'],
    ['Ctrl+Shift+J', 'Control+Shift+j', [before, text + ' ' + after.trim(), sentinel],
      'Joined the current and following SQL lines while preserving both statements.'],
    ['Ctrl+D', 'Control+d', [before, text, text, after], 'Duplicated exactly the current SQL line with no selection.']
  ];
  for (const [key, keyboard, expected, detail] of edits) {
    await goTo(page, row, 5);
    await page.keyboard.press(keyboard);
    await expectRows(page, expected.map(line => line.trim()), true);
    await page.keyboard.press('Control+z');
    await expectRows(page, base);
    record(key, detail);
  }
  await goTo(page, row, text.indexOf('beta') + 1);
  await page.keyboard.press('Control+Shift+ArrowRight');
  await position(page, row, text.indexOf('beta') + 5, 4);
  await page.keyboard.press('Control+Shift+u');
  await expectRows(page, [before, text.replace('beta', 'BETA'), after, sentinel]);
  await page.keyboard.press('Control+z');
  await expectRows(page, base);
  record('Ctrl+Shift+U', 'Uppercased exactly the selected word and verified restoration with Undo.');

  await goTo(page, row, 5);
  await page.keyboard.press('Alt+Shift+ArrowUp');
  await expectRows(page, [text, before, after, sentinel]);
  await position(page, row - 1, 5);
  record('Alt+Shift+Up', 'Moved the complete SQL line one row up and kept the caret inside it.');
  await page.keyboard.press('Alt+Shift+ArrowDown');
  await expectRows(page, base);
  await position(page, row, 5);
  record('Alt+Shift+Down', 'Moved that SQL line down to its original row while keeping the caret column.');
}

async function witnessSaveAll(page, fixture, mode, project, record) {
  const suffix = '_saved_' + mode.toLowerCase();
  const files = [[fixture.primary, primaryMarker], [fixture.second, secondMarker]].map(([file, marker]) => {
    const contents = file.lines.join('\n');
    return { file, marker, contents, changed: contents.replace(marker, marker + suffix), filePath: path.join(project, file.name) };
  });
  for (const { file, marker } of files) {
    await openSqlFixture(page, file.name);
    await placeCursor(page, marker, 0);
    const row = file.lines.findIndex(line => line.includes(marker)) + 1;
    const text = file.lines[row - 1];
    await goTo(page, row, text.length + 1);
    await page.keyboard.insertText(suffix);
    await expectRows(page, [text + suffix]);
  }
  for (const [index, entry] of files.entries()) {
    await part(page, 'editor').getByRole('tab', { name: entry.file.name, selected: index === files.length - 1 })
      .first().waitFor({ timeout });
    assert.equal(fs.readFileSync(entry.filePath, 'utf8'), entry.contents);
  }
  await page.keyboard.press('Control+s');
  const deadline = Date.now() + timeout;
  while (files.some(entry => fs.readFileSync(entry.filePath, 'utf8') !== entry.changed) && Date.now() < deadline) {
    await pause(100);
  }
  for (const entry of files) assert.equal(fs.readFileSync(entry.filePath, 'utf8'), entry.changed);
  record('Ctrl+S', 'Persisted the exact pending edits from both the active and inactive open fixture documents.');
}

async function exerciseSharedEditorKeys(page, mode, step, project) {
  const fixture = modeFiles[mode];
  assert.ok(fixture, 'Choose Java or Database mode.');
  const record = (key, detail) => {
    assert.ok(keymapRows[mode][key], `Unmapped ${mode} editor key ${key}`);
    step(label(mode, key), detail);
  };
  const { primary } = fixture;
  const row = primary.lines.findIndex(line => line.includes(words)) + 1;
  await openSqlFixture(page, primary.name);
  await placeCursor(page, words, 0);
  await witnessCaretAndSelection(page, mode, primary.lines, row, record);
  await witnessIndentAndComments(page, fixture, row, record);
  await witnessUndoRedo(page, mode, primary.lines, row, record);
  if (mode === 'Database') await witnessDatabaseLines(page, primary.lines, row, record);
  await witnessSaveAll(page, fixture, mode, project, record);
}

module.exports = { seedSharedEditorKeys, exerciseSharedEditorKeys, keymapRows, proofLabels };
