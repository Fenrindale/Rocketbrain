'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const proofLabels = {
  I007: 'Java usage search → Alt+F7',
  I095: 'Java basic completion → Ctrl+Space',
  I099: 'Java parameter information → Ctrl+P',
  I100: 'Java quick documentation → Ctrl+Q',
  I125: 'Java Structure tool → Alt+7',
  I138: 'Java workspace symbols → Ctrl+Alt+Shift+N',
  I140: 'Java type declaration → Ctrl+Shift+B',
  I141: 'Java usages peek → Ctrl+Alt+F7',
  I143: 'Java implementation → Ctrl+Alt+B',
  I145: 'Java local usage highlights → Ctrl+Shift+F7',
  I146: 'Java error description → Ctrl+F1',
  I147: 'Java next diagnostic → F2',
  I148: 'Java previous diagnostic → Shift+F2',
  D001: 'Database workspace → Double Shift',
  D002: 'Database workspace → Ctrl+Shift+A',
  D006: 'SQL usage search → Alt+F7',
  D096: 'SQL parameter information → Ctrl+P',
  D097: 'SQL quick documentation → Ctrl+Q',
  D136: 'SQL usages peek → Ctrl+Alt+F7',
  D137: 'SQL local usage highlights → Ctrl+Shift+F7',
  D138: 'SQL error description → Ctrl+F1'
};

const contract = 'KeymapSymbolContract018';
const implementation = 'KeymapSymbolImplementation018';
const caller = 'KeymapSymbolCaller018';
const javaFault = 'KeymapSymbolDiagnostics018';
const method = 'keymapTally';
const contractFile = contract + '.java', implementationFile = implementation + '.java';
const callerFile = caller + '.java', faultFile = javaFault + '.java';
const sqlFile = 'native-symbol-proof-018.sql';
const docText = 'Returns the owned test amount for the supplied label.';
const firstCall = 'service.' + method + '(17, "primaryTag")';
const secondCall = 'service.' + method + '(19, "secondaryTag")';
const signatureFixture = "SUBSTRING('keymap signature input', 1, 3)";
const hoverColumn = 'source_probe.value_text';
const sqlFault = 'source_probe.keymap_missing_column';
const sqlFirst = 'keymap_scope.keymap_value AS keymap_selected';
const sqlSecond = "keymap_scope.keymap_value <> 'keymap_where'";
const typeErrorString = 'Type mismatch: cannot convert from String to int';
const typeErrorBoolean = 'Type mismatch: cannot convert from int to boolean';
const firstError = 'return "wrongReturnType";', secondError = 'return 37;';

const javaFiles = {
  [contractFile]: [
    'package dev.rocketbrain;', '',
    'public interface ' + contract + ' {',
    '    /** ' + docText + ' */',
    '    int ' + method + '(int count, String tag);',
    '}'
  ],
  [implementationFile]: [
    'package dev.rocketbrain;', '',
    'public final class ' + implementation + ' implements ' + contract + ' {',
    '    @Override public int ' + method + '(int count, String tag) {',
    '        return count + tag.length();',
    '    }',
    '}'
  ],
  [callerFile]: [
    'package dev.rocketbrain;', '',
    'final class ' + caller + ' {',
    '    private final ' + contract + ' service = new ' + implementation + '();',
    '    int primaryAmount() {',
    '        return ' + firstCall + ';',
    '    }',
    '    int secondaryAmount() {',
    '        return ' + secondCall + ';',
    '    }',
    '}'
  ],
  [faultFile]: [
    'package dev.rocketbrain;', '',
    'final class ' + javaFault + ' {',
    '    int firstFailure() {',
    '        ' + firstError,
    '    }',
    '    boolean secondFailure() {',
    '        ' + secondError,
    '    }',
    '}'
  ]
};
const sql = [
  'WITH keymap_scope AS (',
  '    SELECT source_probe.value_text AS keymap_value',
  '    FROM transaction_probe AS source_probe',
  ')',
  'SELECT ' + sqlFirst,
  'FROM keymap_scope',
  'WHERE ' + sqlSecond + ';',
  '',
  'SELECT ' + signatureFixture + ' AS signature_probe;',
  '',
  'SELECT ' + hoverColumn + ' FROM transaction_probe AS source_probe;',
  '',
  'SELECT ' + sqlFault + ' FROM transaction_probe AS source_probe;'
];

function seedNativeJavaSymbolProofs(project) {
  const folder = path.join(project, 'src', 'main', 'java', 'dev', 'rocketbrain');
  for (const [file, rows] of Object.entries(javaFiles)) fs.writeFileSync(path.join(folder, file), rows.join('\n') + '\n', { flag: 'wx' });
}

function seedNativeSqlSymbolProofs(project) {
  fs.writeFileSync(path.join(project, sqlFile), sql.join('\n') + '\n', { flag: 'wx' });
}

const timeout = 9500;
const part = (page, name) => page.locator('[id="workbench.parts.' + name + '"]');
const editor = page => part(page, 'editor');
const active = page => editor(page).locator('.monaco-editor.focused:visible').first();
const line = (page, text) => editor(page).locator('.monaco-editor .view-line:visible').filter({ hasText: text }).first();
const picker = page => page.locator('.quick-input-widget:visible').first();
const peek = page => editor(page).locator('.reference-zone-widget:visible').first();
const hover = page => page.locator('.monaco-hover:visible');
const signatures = page => editor(page).locator('.parameter-hints-widget.visible:visible').first();
const markerWidget = page => editor(page).locator('.marker-widget:visible').first();

function sourceLine(rows, marker) {
  const index = rows.findIndex(row => row.includes(marker));
  assert.ok(index >= 0, 'The source fixture must contain the marker.');
  return index + 1;
}

async function position(page, file, text, before = 0) {
  await openSqlFixture(page, file);
  await line(page, text).waitFor({ timeout });
  await placeCursor(page, text, before);
  await page.mouse.move(1, 1);
  await active(page).waitFor({ timeout });
}

async function atLine(page, number) {
  await part(page, 'statusbar').getByText(new RegExp('^Ln ' + number + ', Col \\d+(?: \\(\\d+ selected\\))?$')).first().waitFor({ timeout });
}

async function selectedTab(page, name) {
  await editor(page).getByRole('tab', { name, selected: true }).first().waitFor({ timeout });
}

async function goTo(page, row, column) {
  await page.keyboard.press('Control+g');
  await picker(page).locator('input:visible').first().waitFor({ timeout });
  await page.keyboard.insertText(row + ':' + column);
  await page.keyboard.press('Enter');
  await picker(page).waitFor({ state: 'hidden', timeout });
  await atLine(page, row);
}

async function hideTransientViews(page) {
  if (await peek(page).isVisible()) {
    const close = peek(page).locator('.head .action-label.codicon-close').first();
    if (await close.isVisible()) await close.click({ timeout: 2000 });
  }
  for (let index = 0; index < 2; index++) await page.keyboard.press('Escape');
}

async function takePeekUsage(page, file, expected, row) {
  const references = peek(page).locator('.ref-tree .monaco-list-row');
  const result = references.filter({ hasText: expected }).first();
  const container = references.filter({ has: page.locator('.reference-file .label-name').filter({ hasText: file }) }).first();
  await result.or(container).first().waitFor({ timeout });
  if (await container.isVisible() && await container.getAttribute('aria-expanded') === 'false') {
    await container.locator('.monaco-tl-twistie').click({ timeout });
  }
  await result.waitFor({ timeout });
  await result.dblclick({ timeout });
  if (await peek(page).isVisible()) await peek(page).locator('.head .action-label.codicon-close').first().click({ timeout });
  await peek(page).waitFor({ state: 'hidden', timeout });
  await selectedTab(page, file);
  await atLine(page, row);
}

async function memberArguments(page, file, source, caret, label, activeParameter) {
  await position(page, file, source, caret);
  await signatures(page).waitFor({ state: 'hidden', timeout });
  await page.keyboard.press('Control+p');
  await signatures(page).locator('.signature').filter({ hasText: label }).first().waitFor({ timeout });
  await signatures(page).locator('.parameter.active').filter({ hasText: activeParameter }).first().waitFor({ timeout });
}

async function quickDocumentation(page, file, source, caret, expected, shortcut = 'Control+q') {
  await position(page, file, source, caret);
  const content = hover(page).filter({ hasText: expected }).first();
  await content.waitFor({ state: 'hidden', timeout });
  await page.keyboard.press(shortcut);
  await content.waitFor({ timeout });
}

async function localHighlights(page, file, marker, offset, uses) {
  await position(page, file, marker, offset);
  const before = await active(page).locator('.view-overlays .cdr').evaluateAll(items =>
    [...new Set(items.flatMap(item => [...item.classList].filter(name => name.startsWith('ced-'))))]);
  await page.keyboard.press('Control+Shift+F7');
  await page.waitForFunction(({ uses, before }) => {
    const focused = document.querySelector('[id="workbench.parts.editor"] .monaco-editor.focused');
    if (!focused) return false;
    const targetLines = [...focused.querySelectorAll('.view-lines .view-line')];
    const marks = [...focused.querySelectorAll('.view-overlays .cdr')].flatMap(item => {
      const classes = [...item.classList].filter(name => name.startsWith('ced-') && !before.includes(name));
      if (!classes.length || getComputedStyle(item).borderTopStyle !== 'solid' || getComputedStyle(item).borderTopWidth !== '1px') return [];
      const { y, height, width } = item.getBoundingClientRect();
      return height > 0 && width > 0 ? [{ y: y + height / 2, classes }] : [];
    });
    return marks.some(mark => mark.classes.some(name => uses.every(needle => {
      const target = targetLines.find(item => item.textContent.replaceAll('\u00a0', ' ').includes(needle));
      if (!target) return false;
      const { y, height } = target.getBoundingClientRect();
      return marks.some(point => point.classes.includes(name) && point.y >= y && point.y < y + height);
    })));
  }, { uses, before }, { timeout });
}

async function loadJavaDiagnostics(page) {
  await openSqlFixture(page, faultFile);
  const error = editor(page).locator('.monaco-editor .view-overlays .squiggly-error').nth(1);
  await error.waitFor({ timeout: 14500 });
}

const javaProofs = {
  async I007(page) {
    await position(page, callerFile, firstCall, 'service.'.length);
    await page.keyboard.press('Alt+F7');
    const ui = picker(page);
    await ui.getByText('Find JVM & Spring Usages · Scope', { exact: true }).waitFor({ timeout });
    await ui.getByText('Current File', { exact: true }).click({ timeout });
    const row = sourceLine(javaFiles[callerFile], secondCall);
    const column = javaFiles[callerFile][row - 1].indexOf(method) + 1;
    const result = ui.getByText('Line ' + row + ':' + column, { exact: true }).first();
    await result.waitFor({ timeout });
    await result.click({ timeout });
    await selectedTab(page, callerFile);
    await atLine(page, row);
    return 'Selected Current File and opened the second exact JDT method call from the usage results.';
  },
  async I095(page) {
    await position(page, callerFile, firstCall, 0);
    const row = sourceLine(javaFiles[callerFile], firstCall);
    const prefix = 'service.keymapTal';
    await goTo(page, row, javaFiles[callerFile][row - 1].indexOf(prefix) + prefix.length + 1);
    const widget = editor(page).locator('.suggest-widget.visible:visible').first();
    await widget.waitFor({ state: 'hidden', timeout });
    await page.keyboard.press('Control+Space');
    await widget.locator('.monaco-list-row').filter({ hasText: /\bkeymapTally\b/ }).first().waitFor({ timeout });
    return 'Opened the ordinary completion widget on a member prefix and found the exact method from the declared interface.';
  },
  async I099(page) {
    await memberArguments(page, callerFile, firstCall, firstCall.indexOf('primaryTag') + 2, /keymapTally[\s\S]*int\s+count[\s\S]*String\s+tag/, /String\s+tag/);
    return 'Displayed both JDT parameter names and types for the existing two-argument Java call.';
  },
  async I100(page) {
    await quickDocumentation(page, callerFile, firstCall, 'service.'.length, docText);
    return 'Displayed the interface method’s source Javadoc at its call site.';
  },
  async I125(page) {
    await position(page, callerFile, firstCall);
    await page.keyboard.press('Alt+7');
    const outline = page.locator('.outline-tree:visible').first();
    await outline.getByText(/^primaryAmount\b/).first().waitFor({ timeout });
    await outline.getByText(/^secondaryAmount\b/).first().waitFor({ timeout });
    await page.waitForFunction(() => Boolean(document.activeElement?.closest('.outline-tree')), undefined, { timeout });
    return 'Focused the Structure tree and displayed both actual methods of the current Java file.';
  },
  async I138(page) {
    await position(page, callerFile, firstCall);
    await page.keyboard.press('Control+Alt+Shift+n');
    const input = picker(page).locator('input:visible').first();
    await input.waitFor({ timeout });
    assert.match(await input.inputValue(), /^#/);
    await page.keyboard.insertText(implementation);
    await picker(page).getByText(implementation, { exact: true }).first().click({ timeout });
    await selectedTab(page, implementationFile);
    await line(page, 'class ' + implementation).waitFor({ timeout });
    return 'Found the JDT workspace class by symbol name and opened its declaration.';
  },
  async I140(page) {
    await position(page, callerFile, firstCall, 1);
    await page.keyboard.press('Control+Shift+b');
    await selectedTab(page, contractFile);
    await line(page, 'interface ' + contract).waitFor({ timeout });
    await atLine(page, sourceLine(javaFiles[contractFile], 'interface ' + contract));
    return 'Moved from the service field reference to its interface type declaration.';
  },
  async I141(page) {
    await position(page, callerFile, firstCall, 'service.'.length);
    await page.keyboard.press('Control+Alt+F7');
    await takePeekUsage(page, callerFile, 'secondaryTag', sourceLine(javaFiles[callerFile], secondCall));
    return 'Opened the references peek for the bound JDT method and navigated to the second call.';
  },
  async I143(page) {
    await position(page, contractFile, 'int ' + method, 'int '.length);
    await page.keyboard.press('Control+Alt+b');
    await selectedTab(page, implementationFile);
    await line(page, '@Override public int ' + method).waitFor({ timeout });
    await atLine(page, sourceLine(javaFiles[implementationFile], '@Override public int ' + method));
    return 'Moved from the interface method declaration to its only overriding implementation.';
  },
  async I145(page) {
    await localHighlights(page, callerFile, firstCall, 'service.'.length, ['primaryTag', 'secondaryTag']);
    return 'Painted two new reference-provider decorations on the exact Java calls in the current file.';
  },
  async I146(page) {
    await loadJavaDiagnostics(page);
    await quickDocumentation(page, faultFile, firstError, 'return "'.length, typeErrorString, 'Control+F1');
    return 'Displayed the real JDT integer return-type error under the caret.';
  },
  async I147(page) {
    await loadJavaDiagnostics(page);
    await position(page, faultFile, 'final class ' + javaFault);
    await page.keyboard.press('F2');
    await markerWidget(page).filter({ hasText: typeErrorString }).waitFor({ timeout });
    await atLine(page, sourceLine(javaFiles[faultFile], firstError));
    await page.keyboard.press('F2');
    await markerWidget(page).filter({ hasText: typeErrorBoolean }).waitFor({ timeout });
    await atLine(page, sourceLine(javaFiles[faultFile], secondError));
    return 'Moved in order to two real JDT diagnostics and displayed each corresponding message.';
  },
  async I148(page) {
    await loadJavaDiagnostics(page);
    await position(page, faultFile, secondError);
    const row = sourceLine(javaFiles[faultFile], secondError);
    await goTo(page, row + 1, 1);
    await page.keyboard.press('Shift+F2');
    await markerWidget(page).filter({ hasText: typeErrorBoolean }).waitFor({ timeout });
    await atLine(page, row);
    await page.keyboard.press('Shift+F2');
    await markerWidget(page).filter({ hasText: typeErrorString }).waitFor({ timeout });
    await atLine(page, sourceLine(javaFiles[faultFile], firstError));
    return 'Moved backward through both real JDT diagnostics and displayed the original message at each location.';
  }
};

const sqlProofs = {
  async D001(page) {
    await position(page, sqlFile, sqlFirst);
    await page.keyboard.press('Shift');
    await page.keyboard.press('Shift');
    await picker(page).getByText(/Search Everywhere$/u).first().waitFor({ timeout });
    await page.keyboard.insertText(sqlFile);
    await picker(page).getByText(sqlFile, { exact: true }).first().waitFor({ timeout });
    return 'Opened the workspace search from the Database editor and found the exact owned SQL file.';
  },
  async D002(page) {
    await position(page, sqlFile, sqlFirst);
    await page.keyboard.press('Control+Shift+a');
    await picker(page).getByText('Find Action', { exact: true }).first().waitFor({ timeout });
    await page.keyboard.insertText('Review and Stream a Large Data Import');
    await picker(page).getByText(/Review and Stream a Large Data Import/u).first().waitFor({ timeout });
    return 'Opened the action search and found the installed Database streaming import command.';
  },
  async D006(page) {
    await position(page, sqlFile, sqlFirst, 'keymap_scope.'.length);
    await page.keyboard.press('Alt+F7');
    await takePeekUsage(page, sqlFile, 'keymap_where', sourceLine(sql, sqlSecond));
    return 'Found the local CTE column references with Alt+F7 and opened the exact WHERE-clause use.';
  },
  async D096(page) {
    await memberArguments(page, sqlFile, signatureFixture, signatureFixture.indexOf(', 1, 3') + 2, /SUBSTRING\(subject,\s*start,\s*length\)/, 'start');
    return 'Displayed the built-in SUBSTRING argument names on a live-catalog SQL editor.';
  },
  async D097(page) {
    await quickDocumentation(page, sqlFile, hoverColumn + ' FROM', 'source_probe.'.length, /varchar\(100\)/i);
    return 'Displayed the queried catalog column’s actual VARCHAR(100) type.';
  },
  async D136(page) {
    await position(page, sqlFile, sqlSecond, 'keymap_scope.'.length);
    await page.keyboard.press('Control+Alt+F7');
    await takePeekUsage(page, sqlFile, 'keymap_selected', sourceLine(sql, sqlFirst));
    return 'Opened the native in-editor references peek and navigated to the CTE column’s SELECT usage.';
  },
  async D137(page) {
    await localHighlights(page, sqlFile, sqlFirst, 'keymap_scope.'.length, ['keymap_selected', 'keymap_where']);
    return 'Painted new local-reference decorations in the SELECT and WHERE clauses of the same CTE column.';
  },
  async D138(page) {
    await position(page, sqlFile, sqlFault, 'source_probe.'.length);
    await editor(page).locator('.monaco-editor .view-overlays .squiggly-error').first().waitFor({ timeout });
    await quickDocumentation(page, sqlFile, sqlFault, 'source_probe.'.length,
      'Unknown column ' + sqlFault + '.', 'Control+F1');
    return 'Displayed the selected missing-column diagnostic from the actual connected database catalog.';
  }
};

async function exerciseNativeSymbolProofs(page, mode, step, selection) {
  assert.ok(mode === 'Java' || mode === 'Database', 'Choose Java or Database mode.');
  const cases = mode === 'Java' ? javaProofs : sqlProofs;
  const ids = selection || Object.keys(cases);
  assert.ok(ids.length && new Set(ids).size === ids.length && ids.every(id => Object.hasOwn(cases, id)),
    'Choose distinct proof rows belonging to the active mode.');
  const failures = [];
  for (const id of ids) {
    try {
      await hideTransientViews(page);
      const detail = await cases[id](page);
      step(proofLabels[id], detail);
    } catch (error) { failures.push(new Error(id + ': ' + error.message.split('\n')[0], { cause: error })); }
    finally { await hideTransientViews(page).catch(() => {}); }
  }
  if (failures.length) throw new AggregateError(failures, failures.map(error => error.message).join(' | '));
}

module.exports = { seedNativeJavaSymbolProofs, seedNativeSqlSymbolProofs, exerciseNativeSymbolProofs, proofLabels };
