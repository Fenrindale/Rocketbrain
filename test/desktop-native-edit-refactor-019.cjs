'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const timeout = 10000;
const javaRoot = path.join('src', 'main', 'java', 'dev', 'rocketbrain');
const java = (name, body) => ({
  name: name + '.java', relative: path.join(javaRoot, name + '.java'),
  rows: ['package dev.rocketbrain;', '', 'final class ' + name + ' {', ...body, '}', '']
});
const sql = (name, rows) => ({ name, relative: name, rows: [...rows, ''] });
const fixtures = {
  I017: java('KeymapFormatProof', [
    '    int formatFirst(int left,int right) {',
    '        return left+right;',
    '    }',
    '',
    '    int formatSecond(int left,int right) {',
    '        return left-right;',
    '    }'
  ]),
  I032: java('KeymapJavaIndentProof', [
    '  int reindentProof() {',
    '  return 1729;',
    '  }'
  ]),
  I040: java('KeymapJavaWindowProof', ['    int auxiliaryEditorMarker = 182;']),
  I175: java('KeymapSignatureProof', [
    '    static String entry() { return keymapCombine("bound", 7); }',
    '    private static String keymapCombine(String name, int value) { return name + value; }'
  ]),
  I182: java('KeymapSafeDeleteProof', [
    '    static int entry() { return keptValue(); }',
    '    private static int keptValue() { return 44; }',
    '    private static int obsoleteProofOnly() { return 91; }'
  ]),
  D029: sql('keymap-sql-indent-proof.sql', [
    'DELIMITER $$',
    'CREATE PROCEDURE keymap_indent_probe()',
    'BEGIN',
    ' SELECT 1729 AS keymap_indent_value;',
    'END$$',
    'DELIMITER ;'
  ]),
  D037: sql('keymap-sql-window-proof.sql', ['SELECT 182 AS auxiliary_editor_marker;']),
  D165: sql('keymap-sql-rename-proof.sql', [
    'SELECT refactor_alias.id FROM transaction_probe AS refactor_alias;',
    '-- refactor_alias in this comment stays unchanged.',
    'SELECT refactor_alias.id FROM transaction_probe AS refactor_alias;'
  ])
};

const proofLabels = {
  I017: 'Java editor → Ctrl+Alt+L (document and selection)',
  I032: 'Java editor → Ctrl+Alt+I (selected lines)',
  I040: 'Java editor → Shift+F4 (separate window)',
  I175: 'Java editor → Ctrl+F6 (Change Signature)',
  I182: 'Java editor → Alt+Delete (Safe Delete)',
  D029: 'SQL editor → Ctrl+Alt+I (selected lines)',
  D037: 'SQL editor → Shift+F4 (separate window)',
  D165: 'SQL editor → Shift+F6 (Rename)'
};

function seedNativeEditRefactorProofs(project) {
  fs.mkdirSync(path.join(project, javaRoot), { recursive: true });
  for (const file of Object.values(fixtures)) {
    fs.writeFileSync(path.join(project, file.relative), file.rows.join('\n'), { flag: 'wx' });
  }
}

const nativeEditRefactorProofSettings = {
  'files.autoSave': 'off',
  'editor.insertSpaces': true,
  'editor.detectIndentation': false,
  'editor.tabSize': 4,
  'diffEditor.renderSideBySide': true,
  'diffEditor.useInlineViewWhenSpaceIsLimited': false
};

const editor = page => page.locator('[id="workbench.parts.editor"]');
const tab = (page, file) => editor(page).getByRole('tab', {
  name: new RegExp('^' + file.name.replaceAll('.', '\\.') + '\\b')
});
const picker = page => page.locator('.quick-input-widget:visible').first();
const dialog = page => page.locator('.monaco-dialog-box:visible');
const sourceView = '[id="workbench.parts.editor"] .monaco-editor.focused .view-lines';
const diffView = side => '.monaco-diff-editor .editor.' + side + ' .view-lines';
const read = (project, file) => fs.readFileSync(path.join(project, file.relative), 'utf8');

async function expectRows(page, rows, { selector = sourceView } = {}) {
  await page.waitForFunction(({ rows, selector }) => {
    const views = [...document.querySelectorAll(selector)];
    return views.some(view => {
      const rendered = [...view.querySelectorAll('.view-line')].map(node => ({
        text: node.textContent.replaceAll('\u00a0', ' '),
        bounds: node.getBoundingClientRect()
      })).filter(line => line.bounds.height > 0).sort((a, b) => a.bounds.top - b.bounds.top)
        .map(line => line.text);
      return rendered.some((_, start) => rows.every((row, index) => rendered[start + index] === row));
    });
  }, { rows, selector }, { timeout });
}

async function focusSource(page, file) {
  await tab(page, file).click({ timeout });
  const source = editor(page).locator('.monaco-editor:visible .view-line').filter({ hasText: file.rows[0] }).first();
  await source.click({ timeout });
}

async function undoSource(page, file, expected, project) {
  await focusSource(page, file);
  await page.keyboard.press('Control+z');
  await expectRows(page, expected);
  assert.equal(read(project, file), file.rows.join('\n'));
}

async function closeTransientUi(page) {
  if (await dialog(page).isVisible()) {
    await page.keyboard.press('Escape');
    await dialog(page).waitFor({ state: 'hidden', timeout: 3000 });
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    if (await picker(page).isVisible() ||
        await editor(page).locator('input.rename-input:visible, .rename-box input:visible').count()) {
      await page.keyboard.press('Escape');
    }
  }
}

async function formatJava(page, file, project) {
  const before = file.rows.slice(2, -1);
  await openSqlFixture(page, file.name);
  await focusSource(page, file);
  await expectRows(page, before);
  await page.keyboard.press('Control+Alt+l');
  await expectRows(page, ['        return left + right;']);
  await expectRows(page, ['        return left - right;']);
  assert.equal(read(project, file), file.rows.join('\n'));
  await undoSource(page, file, before, project);

  await placeCursor(page, 'return left+right;', 1);
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  await page.keyboard.press('Control+Alt+l');
  await expectRows(page, ['        return left + right;']);
  await expectRows(page, ['        return left-right;']);
  await undoSource(page, file, before, project);
  return 'Formatted both methods without a selection, then formatted only the selected return expression. Both edits were reversed with Undo.';
}

async function reindent(page, file, project, before, after) {
  await openSqlFixture(page, file.name);
  await focusSource(page, file);
  await expectRows(page, before);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+Alt+i');
  await expectRows(page, after);
  await undoSource(page, file, before, project);
  return 'Recalculated leading spaces for the selected block, preserved statement text, and restored the original indent with Undo.';
}

async function detachedEditor(page, file, marker) {
  await openSqlFixture(page, file.name);
  await focusSource(page, file);
  await expectRows(page, [marker]);
  const context = page.context();
  const previous = new Set(context.pages());
  const [auxiliary] = await Promise.all([
    context.waitForEvent('page', { predicate: candidate => !previous.has(candidate), timeout: 12000 }),
    page.keyboard.press('Shift+F4')
  ]);
  try {
    await auxiliary.bringToFront();
    await expectRows(auxiliary, [marker], { selector: '.monaco-editor .view-lines' });
    assert.ok(await tab(page, file).count(), 'The main window retains the original source tab.');
  } finally {
    if (!auxiliary.isClosed()) await auxiliary.close();
    await page.bringToFront();
  }
  return 'Opened a distinct editor window with the same selected file and exact source marker, while preserving the original tab.';
}

async function applyJavaPreview(page, file, project, before, after, removed) {
  const apply = dialog(page).getByRole('button', { name: 'Apply Refactoring', exact: true });
  await apply.waitFor({ timeout: 60000 });
  await expectRows(page, before, { selector: diffView('original') });
  await expectRows(page, after, { selector: diffView('modified') });
  if (removed) {
    assert.equal(await page.locator(diffView('modified') + ' .view-line').filter({ hasText: removed }).count(), 0);
  }
  assert.equal(read(project, file), file.rows.join('\n'));
  await apply.click({ timeout });
  await dialog(page).waitFor({ state: 'hidden', timeout });
  await focusSource(page, file);
  await expectRows(page, after);
  assert.equal(read(project, file), file.rows.join('\n'));
}

async function changeSignature(page, file, project) {
  const before = file.rows.slice(3, 5);
  const after = [
    '    static String entry() { return keymapCombine(7, "bound"); }',
    '    private static String keymapCombine(int value, String name) { return name + value; }'
  ];
  await openSqlFixture(page, file.name);
  await placeCursor(page, 'keymapCombine(String name, int value)', 1);
  await page.keyboard.press('Control+F6');
  const parametersChoice = picker(page).getByText('Change Parameters', { exact: true });
  const title = picker(page).getByText('Change Signature · keymapCombine', { exact: true });
  await parametersChoice.or(title).first().waitFor({ timeout: 45000 });
  if (await parametersChoice.isVisible()) await parametersChoice.click({ timeout });
  await title.waitFor({ timeout });
  const input = picker(page).locator('input');
  const { parameters } = JSON.parse(await input.inputValue());
  assert.deepEqual(parameters.map(parameter => [parameter.name, parameter.originalIndex]), [['name', 0], ['value', 1]]);
  await input.fill(JSON.stringify({ parameters: [...parameters].reverse() }));
  await page.keyboard.press('Enter');
  await applyJavaPreview(page, file, project, before, after);
  await undoSource(page, file, before, project);
  return 'Opened Change Signature for the selected Java declaration, reordered parameters and the resolved caller through the review dialog, and restored both edits with Undo.';
}

async function safeDelete(page, file, project) {
  const before = file.rows.slice(3, 6);
  const kept = before.slice(0, 2);
  await openSqlFixture(page, file.name);
  await placeCursor(page, 'obsoleteProofOnly()', 1);
  await page.keyboard.press('Alt+Delete');
  await applyJavaPreview(page, file, project, before, kept, 'obsoleteProofOnly');
  const removed = editor(page).locator('.monaco-editor.focused .view-line').filter({ hasText: 'obsoleteProofOnly' });
  await removed.first().waitFor({ state: 'hidden', timeout });
  await undoSource(page, file, before, project);
  return 'Opened the Safe Delete review and applied removal of the unused private declaration, preserved the referenced sibling, and restored the original source with Undo.';
}

async function renameSql(page, file, project) {
  const column = file.rows[0].lastIndexOf('refactor_alias');
  await openSqlFixture(page, file.name);
  await placeCursor(page, 'AS refactor_alias', 'AS '.length);
  const position = page.locator('[id="workbench.parts.statusbar"]')
    .getByText(new RegExp('^Ln 1, Col (' + (column + 2) + '|' + (column + 3) + ')$')).first();
  await position.waitFor({ timeout });
  await page.keyboard.press('Shift+F6');
  const input = editor(page).locator('input.rename-input:visible, .rename-box input:visible').first();
  await input.waitFor({ timeout });
  assert.equal(await input.inputValue(), 'refactor_alias');
  await input.press('Control+a');
  await page.keyboard.insertText('selected_alias');
  assert.equal(await input.inputValue(), 'selected_alias');
  await input.press('Enter');
  await input.waitFor({ state: 'hidden', timeout });
  const before = file.rows.slice(0, -1);
  const after = [
    'SELECT ' + '\x60selected_alias\x60.id FROM transaction_probe AS \x60selected_alias\x60;',
    ...before.slice(1)
  ];
  await expectRows(page, after);
  assert.equal(read(project, file), file.rows.join('\n'));
  await undoSource(page, file, before, project);
  return 'Renamed the SQL alias declaration and its SELECT reference. The comment and the independent statement with the same alias stayed intact.';
}

const proofs = {
  Java: {
    I017: formatJava,
    I032: (page, file, project) => reindent(page, file, project, file.rows.slice(2, -1), [
      'final class KeymapJavaIndentProof {',
      '    int reindentProof() {',
      '        return 1729;',
      '    }',
      '}'
    ]),
    I040: (page, file) => detachedEditor(page, file, file.rows[3]),
    I175: changeSignature,
    I182: safeDelete
  },
  Database: {
    D029: (page, file, project) => reindent(page, file, project, file.rows.slice(2, 5), [
      'BEGIN',
      '    SELECT 1729 AS keymap_indent_value;',
      'END$$'
    ]),
    D037: (page, file) => detachedEditor(page, file, file.rows[0]),
    D165: renameSql
  }
};

async function exerciseNativeEditRefactorProofs(page, mode, step, project, selection) {
  assert.ok(Object.hasOwn(proofs, mode), 'Choose Java or Database mode.');
  const cases = proofs[mode];
  const ids = selection || Object.keys(cases).sort((left, right) =>
    Number(['I040', 'D037'].includes(left)) - Number(['I040', 'D037'].includes(right)));
  assert.ok(ids.length && new Set(ids).size === ids.length && ids.every(id => Object.hasOwn(cases, id)),
    'Choose distinct proof rows belonging to the active mode.');
  const failures = [];
  for (const id of ids) {
    try {
      await closeTransientUi(page);
      const detail = await cases[id](page, fixtures[id], project);
      step(proofLabels[id], detail);
    } catch (error) {
      const detail = error.message.split('\n').map(line => line.trim()).filter(Boolean).slice(0, 4).join(' ');
      failures.push(new Error(id + ': ' + detail, { cause: error }));
    } finally {
      await closeTransientUi(page).catch(() => {});
    }
  }
  if (failures.length) throw new AggregateError(failures, failures.map(error => error.message).join(' | '));
}

module.exports = {
  seedNativeEditRefactorProofs, nativeEditRefactorProofSettings, exerciseNativeEditRefactorProofs, proofLabels
};
