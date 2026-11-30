'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const activeTab = (page, name) => editor(page).getByRole('tab', { name, selected: true });

const extractionFile = project => path.join(project, 'src', 'main', 'java', 'dev', 'rocketbrain', 'ShortcutExtract.java');

function seedExtractionShortcutFixture(project) {
  fs.writeFileSync(extractionFile(project), [
    'package dev.rocketbrain;', '', 'final class ShortcutExtract {',
    '    static void render(int value) {',
    '        System.out.println(value + 1);',
    '        System.out.println("after extraction");', '    }', '}', ''
  ].join('\n'), { flag: 'wx' });
}

async function exerciseExtractionShortcut(page, step, project) {
  const source = extractionFile(project);
  const before = fs.readFileSync(source, 'utf8');
  const picker = page.locator('.quick-input-widget:visible').first();
  await page.keyboard.press('Control+Shift+n');
  await picker.locator('input').waitFor({ timeout: 10000 });
  await page.keyboard.insertText('ShortcutExtract.java');
  await picker.getByText('ShortcutExtract.java', { exact: true }).first().click({ timeout: 12000 });
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  const name = /^ShortcutExtract\.java\b/;
  await activeTab(page, name).waitFor({ timeout: 12000 });
  const statement = lines(page).filter({ hasText: 'System.out.println(value + 1);' }).first();
  await statement.click({ timeout: 10000 });
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('Control+Alt+m');
  await picker.getByText('Extract Java Method', { exact: true }).waitFor({ timeout: 10000 });
  await picker.locator('input').fill('shortcutHelper');
  await page.keyboard.press('Enter');
  const dialog = page.locator('.monaco-dialog-box:visible');
  const apply = dialog.getByRole('button', { name: 'Apply Refactoring', exact: true });
  await apply.waitFor({ timeout: 60000 });
  await activeTab(page, /Extract Java Method.*shortcutHelper.*ShortcutExtract\.java/).waitFor({ timeout: 12000 });
  await lines(page).filter({ hasText: 'shortcutHelper(value);' }).first().waitFor({ timeout: 10000 });
  assert.equal(fs.readFileSync(source, 'utf8'), before);
  await apply.click({ timeout: 12000 });
  await dialog.waitFor({ state: 'hidden', timeout: 10000 });
  await editor(page).getByRole('tab', { name }).first().click({ timeout: 10000 });
  const call = lines(page).filter({ hasText: 'shortcutHelper(value);' }).first();
  await call.waitFor({ timeout: 12000 });
  await lines(page).filter({ hasText: /private\s+static\s+void\s+shortcutHelper\(int\s+value\)/ }).first().waitFor({ timeout: 10000 });
  assert.equal(fs.readFileSync(source, 'utf8'), before);
  await call.click({ timeout: 10000 });
  await page.keyboard.press('Control+z');
  await statement.waitFor({ timeout: 10000 });
  assert.equal(await lines(page).filter({ hasText: 'shortcutHelper' }).count(), 0);
  step('Java editor → Ctrl+Alt+M', 'Reviewed and applied a compiler-checked private method and replacement call, then reverted with one Undo');
  await editor(page).getByRole('tab', { name: /\bApp\.java/ }).first().click({ timeout: 10000 });
}

const shortcutSources = project => path.dirname(extractionFile(project));
const moveDestination = project => path.join(shortcutSources(project), 'shortcutdestination');
const refactoringFile = project => path.join(shortcutSources(project), 'ShortcutRefactor.java');

function seedRefactoringShortcutFixture(project) {
  const settings = path.join(project, '.vscode', 'settings.json');
  const settingsValue = fs.existsSync(settings) ? JSON.parse(fs.readFileSync(settings, 'utf8')) : {};
  fs.mkdirSync(path.dirname(settings), { recursive: true });
  fs.writeFileSync(settings, JSON.stringify({ ...settingsValue, 'files.simpleDialog.enable': true }));
  fs.writeFileSync(refactoringFile(project), [
    'package dev.rocketbrain;', '', 'final class ShortcutRefactor {',
    '    int local(int input) {', '        return input + 12;', '    }',
    '    int field(int input) {', '        return input + 13;', '    }',
    '    int inline(int input) {', '        return twice(input);', '    }',
    '    private static int twice(int input) { return input * 2; }', '}', ''
  ].join('\n'), { flag: 'wx' });
  fs.writeFileSync(path.join(shortcutSources(project), 'ShortcutMove.java'), [
    'package dev.rocketbrain;', '', 'public final class ShortcutMove {',
    '    public static int moveValue(int input) { return input + 1; }', '}', ''
  ].join('\n'), { flag: 'wx' });
  fs.mkdirSync(moveDestination(project));
  fs.writeFileSync(path.join(moveDestination(project), 'MoveDestination.java'), [
    'package dev.rocketbrain.shortcutdestination;', '', 'public final class MoveDestination {}', ''
  ].join('\n'), { flag: 'wx' });
}

async function openShortcutFile(page, picker, filename) {
  await page.keyboard.press('Control+Shift+n');
  await picker.locator('input').waitFor({ timeout: 10000 });
  await page.keyboard.insertText(filename);
  await picker.getByText(filename, { exact: true }).first().click({ timeout: 12000 });
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  await activeTab(page, filename).waitFor({ timeout: 12000 });
}

async function selectOnLine(page, marker, selection, length = selection.length) {
  const line = lines(page).filter({ hasText: marker }).first();
  await line.click({ timeout: 10000 });
  const offset = (await line.textContent()).replaceAll('\u00a0', ' ').indexOf(selection);
  assert.ok(offset >= 0, selection + ' must appear in the selected line');
  await page.keyboard.press('End');
  await page.keyboard.press('Home');
  await page.keyboard.press('Home');
  for (let index = 0; index < offset; index++) await page.keyboard.press('ArrowRight');
  for (let index = 0; index < length; index++) await page.keyboard.press('Shift+ArrowRight');
}

async function exerciseProjectTreeMove(page, step, picker, filename) {
  const sidebar = page.locator('[id="workbench.parts.sidebar"]');
  const header = sidebar.locator('.pane-header').getByText('Project', { exact: true }).first();
  const pane = header.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " pane ")][1]');
  const tree = pane.locator('.monaco-list[tabindex="0"]').first();
  if (!await tree.isVisible()) await header.click({ timeout: 10000 });
  const rowFor = name => tree.locator('.monaco-list-row').filter({ has: page.getByText(name, { exact: true }) });
  const requireRowFocus = row => row.and(tree.locator('.monaco-list-row.focused')).waitFor({ timeout: 8000 });
  for (const name of ['maven', 'src', 'main', 'java', 'dev', 'rocketbrain']) {
    const row = rowFor(name);
    await row.getByText(name, { exact: true }).click({ timeout: 12000 });
    if (await row.getAttribute('aria-expanded') === 'false') await row.locator('.monaco-tl-twistie').click();
    await row.and(tree.locator('[aria-expanded="true"]')).waitFor({ timeout: 8000 });
  }

  // Wait for the active tree row to arrive at the extension host keybinding context.
  await requireRowFocus(rowFor('rocketbrain'));
  await delay(200);
  await page.keyboard.press('F6');
  await picker.getByText('Move Java package rocketbrain', { exact: true }).waitFor({ timeout: 10000 });
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  step('Java Project package row → F6', 'Opened the selected package destination chooser from the Project tree');

  const fileRow = rowFor(filename);
  await tree.focus({ timeout: 10000 });
  await requireRowFocus(rowFor('rocketbrain'));
  const focusedFile = fileRow.and(tree.locator('.monaco-list-row.focused'));
  // The target may start outside the rendered portion of the virtualized tree.
  for (let index = 0; index < 40 && !await focusedFile.isVisible(); index++) {
    await page.keyboard.press('ArrowDown');
  }
  await requireRowFocus(fileRow);
  await delay(200);
  await page.keyboard.press('F6');
  await picker.getByText('Move Java file ' + filename, { exact: true }).waitFor({ timeout: 10000 });
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  step('Java Project file row → F6', 'Opened the destination chooser for the focused project file instead of the active editor');
}

async function exerciseRefactoringShortcuts(page, step, project) {
  const picker = page.locator('.quick-input-widget:visible').first();
  const dialog = page.locator('.monaco-dialog-box:visible');
  const apply = dialog.getByRole('button', { name: 'Apply Refactoring', exact: true });
  const source = refactoringFile(project);
  const before = fs.readFileSync(source, 'utf8');
  const filename = 'ShortcutRefactor.java';
  const sourceTab = editor(page).getByRole('tab', { name: /^ShortcutRefactor\.java\b/ }).first();

  await openShortcutFile(page, picker, filename);
  for (const entry of [
    { key: 'v', title: 'Extract Java Local Variable', expression: 'input + 12', name: 'shortcutLocal',
      snippet: /int\s+shortcutLocal\s*=\s*input\s*\+\s*12;/ },
    { key: 'f', title: 'Extract Java Field', expression: 'input + 13', name: 'shortcutState',
      snippet: /private\s+int\s+shortcutState;/ }
  ]) {
    const statement = 'return ' + entry.expression + ';';
    await selectOnLine(page, statement, entry.expression);
    await page.keyboard.press('Control+Alt+' + entry.key);
    await picker.getByText(entry.title, { exact: true }).waitFor({ timeout: 45000 });
    await picker.locator('input').fill(entry.name);
    await page.keyboard.press('Enter');
    await apply.waitFor({ timeout: 60000 });
    await lines(page).filter({ hasText: entry.snippet }).first().waitFor({ timeout: 12000 });
    assert.equal(fs.readFileSync(source, 'utf8'), before);
    await apply.click();
    await dialog.waitFor({ state: 'hidden', timeout: 10000 });
    await sourceTab.click({ timeout: 10000 });
    const rewritten = lines(page).filter({ hasText: new RegExp('return\\s+(?:this\\.)?' + entry.name + ';') }).first();
    await rewritten.click({ timeout: 12000 });
    await lines(page).filter({ hasText: entry.snippet }).first().waitFor({ timeout: 10000 });
    await page.keyboard.press('Control+z');
    await lines(page).filter({ hasText: statement }).first().waitFor({ timeout: 10000 });
    step('Java editor → Ctrl+Alt+' + entry.key.toUpperCase(), 'Reviewed, applied and undid ' + entry.title.toLowerCase() +
      ' with its named declaration and replacement return value');
  }

  const call = 'return twice(input);';
  await selectOnLine(page, call, 'twice(input)');
  await page.keyboard.press('Control+Alt+n');
  await apply.waitFor({ timeout: 60000 });
  await activeTab(page, /Inline Java Method Call.*twice.*ShortcutRefactor\.java/).waitFor({ timeout: 12000 });
  assert.equal(fs.readFileSync(source, 'utf8'), before);
  await apply.click();
  await dialog.waitFor({ state: 'hidden', timeout: 10000 });
  await sourceTab.click({ timeout: 10000 });
  await lines(page).filter({ hasText: /rbInlineArgument1\s*=\s*input/ }).first().click({ timeout: 12000 });
  await lines(page).filter({ hasText: /return\s+\(int\)\(rbInlineArgument1\s*\*\s*2\);/ }).first().waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+z');
  await lines(page).filter({ hasText: call }).first().waitFor({ timeout: 10000 });
  step('Java editor → Ctrl+Alt+N', 'Reviewed and inlined the selected method call with one evaluation of its argument; Undo restored the call');

  const moving = 'ShortcutMove.java';
  const oldFile = path.join(shortcutSources(project), moving);
  const newFile = path.join(moveDestination(project), moving);
  await exerciseProjectTreeMove(page, step, picker, moving);
  await sourceTab.click({ timeout: 10000 });
  await lines(page).filter({ hasText: 'class ShortcutRefactor' }).first().click({ timeout: 10000 });
  await openShortcutFile(page, picker, moving);
  await selectOnLine(page, 'int moveValue', 'moveValue', 1);
  await page.keyboard.press('F6');
  await picker.getByText('Choose the destination public Java class', { exact: true }).waitFor({ timeout: 12000 });
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  step('Java static member → F6', 'Opened the static-member destination selector for the caret declaration');

  await selectOnLine(page, 'class ShortcutMove', 'ShortcutMove', 1);
  await page.keyboard.press('F6');
  await picker.getByText('Move Java file ' + moving, { exact: true }).waitFor({ timeout: 12000 });
  await picker.locator('input[placeholder="Folder path"]').fill(moveDestination(project) + path.sep);
  await picker.getByRole('button', { name: 'OK', exact: true }).click({ timeout: 12000 });
  await apply.waitFor({ timeout: 60000 });
  const packageDeclaration = 'package dev.rocketbrain.shortcutdestination;';
  await lines(page).filter({ hasText: packageDeclaration }).first().waitFor({ timeout: 12000 });
  assert.ok(fs.existsSync(oldFile));
  assert.equal(fs.existsSync(newFile), false);
  await apply.click();
  await dialog.waitFor({ state: 'hidden', timeout: 10000 });
  const moveDeadline = Date.now() + 12000;
  while (fs.existsSync(oldFile) && Date.now() < moveDeadline) await delay(100);
  assert.equal(fs.existsSync(oldFile), false);
  assert.ok(fs.existsSync(newFile));
  await editor(page).getByRole('tab', { name: /^ShortcutMove\.java\b/ }).first().click({ timeout: 10000 });
  await lines(page).filter({ hasText: packageDeclaration }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+s');
  const saveDeadline = Date.now() + 10000;
  while (!fs.readFileSync(newFile, 'utf8').includes(packageDeclaration) && Date.now() < saveDeadline) await delay(100);
  assert.ok(fs.readFileSync(newFile, 'utf8').includes(packageDeclaration), 'The moved file must contain the saved destination package.');
  step('Java class declaration → F6', 'Selected a destination package, reviewed the package update, moved the file and saved the updated declaration');
  await editor(page).getByRole('tab', { name: /\bApp\.java/ }).first().click({ timeout: 10000 });
}

function seedJavaKeymapFixture(project) {
  const folder = path.join(project, 'src', 'test', 'java', 'dev', 'rocketbrain');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'AppTest.java'), [
    'package dev.rocketbrain;',
    '',
    'final class AppTest {',
    '    App subject() { return new App(); }',
    '}', ''
  ].join('\n'), { flag: 'wx' });
  const source = path.join(project, 'src', 'main', 'java', 'dev', 'rocketbrain');
  fs.writeFileSync(path.join(source, 'ShortcutParent.java'), [
    'package dev.rocketbrain;', '', 'class ShortcutParent {',
    '    String shortcutLabel() { return "parent"; }', '}', ''
  ].join('\n'), { flag: 'wx' });
  fs.writeFileSync(path.join(source, 'ShortcutChild.java'), [
    'package dev.rocketbrain;', '', 'final class ShortcutChild extends ShortcutParent {',
    '    @Override String shortcutLabel() { return "child"; }', '}', ''
  ].join('\n'), { flag: 'wx' });
}

function seedJavaSmartStepFixture(project) {
  const source = path.join(project, 'src', 'main', 'java', 'dev', 'rocketbrain');
  fs.writeFileSync(path.join(source, 'ShortcutCallSites.java'), [
    'package dev.rocketbrain;', '', 'final class ShortcutCallSites {',
    '    static String choose(int ignored) {',
    '        return ""; // INTEGER_CALL',
    '    }',
    '    static String choose(String value) {',
    '        String selected = value; // TARGETED_STRING_CALL',
    '        String skipped = ForceStepCalls.enter(selected); // NORMAL_SKIP_GATE',
    '        String forced = ForceStepCalls.enter(skipped); // FORCE_CALL_GATE',
    '        String checked = ForceStepCalls.enter(forced); // AFTER_FORCE_GATE',
    '        return checked; // STILL_FILTERED',
    '    }',
    '    static String join(String first, String second) { return first + second; }',
    '}', ''
  ].join('\n'), { flag: 'wx' });
  fs.writeFileSync(path.join(source, 'ForceStepCalls.java'), [
    'package dev.rocketbrain;', '', 'final class ForceStepCalls {',
    '    static String enter(String value) {',
    '        return value; // FORCE_STEP_BODY',
    '    }', '}', ''
  ].join('\n'), { flag: 'wx' });
  const app = path.join(source, 'App.java');
  const ordinaryCall = 'greeter.greet("Rocketbrain")';
  const nestedCall = 'greeter.greet(ShortcutCallSites.join(ShortcutCallSites.choose(4), ShortcutCallSites.choose("Rocketbrain")))';
  const text = fs.readFileSync(app, 'utf8');
  assert.equal(text.split(ordinaryCall).length, 2, 'The fixture needs one stable source breakpoint call.');
  fs.writeFileSync(app, text.replace(ordinaryCall, nestedCall));
}

async function exerciseTestNavigation(page, step) {
  await lines(page).filter({ hasText: /class\s+App\b/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+t');
  await activeTab(page, /AppTest\.java/).waitFor({ timeout: 15000 });
  await lines(page).filter({ hasText: /class\s+AppTest\b/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+t');
  await activeTab(page, /\bApp\.java/).waitFor({ timeout: 15000 });
  step('Java source and test editor → Ctrl+Shift+T', 'App.java opened its Maven test source AppTest.java, and the same key returned to App.java');
}

async function exerciseJavaExistingKeys(page, step) {
  await lines(page).filter({ hasText: /class\s+App\b/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Alt+Insert');
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.getByText('Generate Java Members · App', { exact: true }).waitFor({ timeout: 12000 });
  await picker.getByText('Constructor', { exact: true }).first().waitFor({ timeout: 8000 });
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  step('Java editor → Alt+Insert', 'Opened Generate Java Members for App and offered a constructor');

  await lines(page).filter({ hasText: 'greeter.greet' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Alt+Shift+t');
  await picker.getByText('Refactor Java selection', { exact: true }).waitFor({ timeout: 12000 });
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  step('Java editor → Ctrl+Alt+Shift+T', 'Opened the Java refactoring picker for the current source');

  await page.keyboard.press('Control+Shift+n');
  await picker.locator('input').waitFor({ timeout: 10000 });
  await page.keyboard.insertText('ShortcutChild.java');
  await picker.getByText('ShortcutChild.java', { exact: true }).first().click({ timeout: 12000 });
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  await activeTab(page, /ShortcutChild\.java/).waitFor({ timeout: 10000 });
  const method = lines(page).filter({ hasText: 'shortcutLabel' }).first();
  const menu = page.locator('.menubar-menu-button.open:visible').first();
  if (await menu.isVisible()) await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden', timeout: 5000 });
  await method.click({ timeout: 10000 });
  await editor(page).locator('.monaco-editor.focused:visible').first().waitFor({ timeout: 5000 });
  const column = (await method.textContent()).indexOf('shortcutLabel') + 4;
  await page.keyboard.press('End');
  await page.keyboard.press('Home');
  await page.keyboard.press('Home');
  for (let offset = 0; offset < column; offset++) await page.keyboard.press('ArrowRight');
  const cursor = page.locator('[id="workbench.parts.statusbar"]').getByText(`Ln 4, Col ${column + 1}`, { exact: true });
  await cursor.waitFor({ timeout: 5000 });
  await page.keyboard.press('Control+u');
  await activeTab(page, /ShortcutParent\.java/).waitFor({ timeout: 15000 });
  await lines(page).filter({ hasText: 'shortcutLabel' }).first().waitFor({ timeout: 10000 });
  step('Java override → Ctrl+U', 'Navigated from ShortcutChild.shortcutLabel to ShortcutParent.shortcutLabel');

  await editor(page).getByRole('tab', { name: /\bApp\.java/ }).click({ timeout: 10000 });
  await lines(page).filter({ hasText: /class\s+App\b/ }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+F8');
  const breakpoints = page.locator('.pane-header:visible').getByText('Breakpoints', { exact: true }).first();
  await breakpoints.waitFor({ timeout: 12000 });
  const pane = breakpoints.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " pane ")][1]');
  await pane.getByText('App.java', { exact: true }).first().waitFor({ timeout: 10000 });
  step('Java workspace → Ctrl+Shift+F8', 'Opened the Breakpoints tool window with the App.java breakpoint');
}

async function exerciseJavaMethodNavigation(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  await page.keyboard.press('Control+Shift+n');
  await picker.locator('input').waitFor({ timeout: 10000 });
  await page.keyboard.insertText('ShortcutCallSites.java');
  await picker.getByText('ShortcutCallSites.java', { exact: true }).first().click({ timeout: 12000 });
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  await activeTab(page, /ShortcutCallSites\.java/).waitFor({ timeout: 10000 });
  await lines(page).filter({ hasText: 'class ShortcutCallSites' }).first().click({ timeout: 10000 });
  const position = (line, column) => page.locator('[id="workbench.parts.statusbar"]')
    .getByText(`Ln ${line}, Col ${column}`, { exact: true }).waitFor({ timeout: 12000 });
  await page.keyboard.press('Alt+ArrowDown');
  await position(4, 19);
  await page.keyboard.press('Alt+ArrowDown');
  await position(7, 19);
  step('Java editor → Alt+Down', 'Moved the caret to both choose method declarations in source order.');
  await page.keyboard.press('Alt+ArrowUp');
  await position(4, 19);
  step('Java editor → Alt+Up', 'Returned the caret to the preceding overload’s identifier.');
  await editor(page).getByRole('tab', { name: /\bApp\.java/ }).click({ timeout: 10000 });
}

async function evaluationFrame(page) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      if (!frame.url().startsWith('vscode-webview://')) continue;
      const heading = frame.getByRole('heading', { name: 'Evaluate Expression', exact: true });
      if (await heading.isVisible().catch(() => false)) return frame;
    }
    await delay(100);
  }
  throw Error('Alt+F8 did not open the expression evaluation view.');
}

async function exerciseJavaEvaluate(page, step) {
  await activeTab(page, /\bApp\.java/).waitFor({ timeout: 12000 });
  await lines(page).filter({ hasText: 'greeter.greet' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Alt+F8');
  const frame = await evaluationFrame(page);
  const input = frame.getByRole('textbox', { name: 'Expression', exact: true });
  await input.fill('args.length + 7', { timeout: 10000 });
  await input.press('Enter');
  const result = frame.locator('#evaluation-result');
  await result.waitFor({ timeout: 14000 });
  assert.equal((await result.textContent()).trim(), '7');
  await input.fill('rocketbrainMissingLocal + 1');
  await input.press('Enter');
  const error = frame.locator('#evaluation-error');
  await error.filter({ hasText: /cannot|error|resolve|invalid|unknown/i }).waitFor({ timeout: 12000 });
  step('Paused Java editor → Alt+F8, Enter', 'Evaluated args.length + 7 to 7 in the actual App.main frame and showed a Java error for an unknown local');

  const evaluation = activeTab(page, /Evaluate Expression/);
  await evaluation.hover();
  await evaluation.locator('.tab-actions .action-label[aria-label*="Close"]').first().click({ timeout: 12000 });
  await activeTab(page, /\bApp\.java/).waitFor({ timeout: 12000 });
  await lines(page).filter({ hasText: 'greeter.greet' }).first().click({ timeout: 10000 });
}

async function exerciseJavaQuickDebug(page, step) {
  const picker = page.locator('.quick-input-widget:visible').first();
  await lines(page).filter({ hasText: 'greeter.greet' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Control+Shift+n');
  await picker.locator('input').waitFor({ timeout: 10000 });
  await page.keyboard.insertText('Greeter.java');
  await picker.getByText('Greeter.java', { exact: true }).first().click({ timeout: 12000 });
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  await activeTab(page, /\bGreeter\.java/).waitFor({ timeout: 12000 });
  await lines(page).filter({ hasText: 'String greet(String name)' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Alt+F10');
  await activeTab(page, /\bApp\.java/).waitFor({ timeout: 12000 });
  await stoppedLine(page, 'greeter.greet');
  step('Paused Java editor → Alt+F10', 'Returned from Greeter.java to the currently executing App.main source line.');

  // The visible argument has an injected JDT parameter label. Use the source column.
  await page.keyboard.press('Control+g');
  await picker.locator('input').waitFor({ timeout: 10000 });
  await page.keyboard.insertText('6:90');
  await page.keyboard.press('Enter');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  const statusbar = page.locator('[id="workbench.parts.statusbar"]');
  await statusbar.getByText('Ln 6, Col 90', { exact: true }).waitFor({ timeout: 10000 });
  await page.keyboard.press('Shift+ArrowRight');
  await statusbar.getByText('Ln 6, Col 91 (1 selected)', { exact: true }).waitFor({ timeout: 10000 });
  await page.keyboard.press('Control+Alt+F8');
  await picker.getByText('Quick Evaluate Expression', { exact: true }).first().waitFor({ timeout: 12000 });
  const result = picker.locator('.monaco-list-row').filter({ has: page.getByText('4', { exact: true }) });
  await result.getByText('int', { exact: true }).waitFor({ timeout: 10000 });
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  step('Paused Java editor → Ctrl+Alt+F8', 'Evaluated the selected Java expression in the paused frame and displayed the int result by keyboard.');
}

async function exerciseJavaSmartStep(page, step) {
  await activeTab(page, /\bApp\.java/).waitFor({ timeout: 12000 });
  await lines(page).filter({ hasText: 'greeter.greet' }).first().click({ timeout: 10000 });
  await page.keyboard.press('Shift+F7');
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.getByText('Step Into a Java Call', { exact: true }).waitFor({ timeout: 12000 });
  await picker.getByText(/choose\(4\)$/).first().waitFor({ timeout: 8000 });
  await picker.locator('input').fill('choose("Rocketbrain")');
  await picker.locator('.monaco-list-row.focused').getByText(/choose\("Rocketbrain"\)$/).waitFor({ timeout: 8000 });
  await page.keyboard.press('Enter');
  await activeTab(page, /ShortcutCallSites\.java/).waitFor({ timeout: 15000 });
  await stoppedLine(page, 'TARGETED_STRING_CALL');
  step('Paused Java editor → Shift+F7', 'Selected the nested choose(String) call and stopped inside its body.');
}

async function stoppedLine(page, marker) {
  const candidates = lines(page).filter({ hasText: marker });
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const found = await candidates.evaluateAll(nodes => nodes.find(line => {
      const bounds = line.getBoundingClientRect();
      const center = (bounds.top + bounds.bottom) / 2;
      return [...line.closest('.monaco-editor').querySelectorAll('.debug-top-stack-frame-line')].some(mark => {
        const background = mark.getBoundingClientRect();
        return center >= background.top && center < background.bottom;
      });
    })?.textContent);
    if (found) return found;
    await delay(100);
  }
  throw Error(`The Java debugger did not stop at ${marker}.`);
}

async function exerciseJavaForceStep(page, step) {
  await page.keyboard.press('F8');
  await stoppedLine(page, 'NORMAL_SKIP_GATE');
  await page.keyboard.press('F7');
  await stoppedLine(page, 'FORCE_CALL_GATE');
  await page.keyboard.press('Alt+Shift+F7');
  await activeTab(page, /ForceStepCalls\.java/).waitFor({ timeout: 15000 });
  await stoppedLine(page, 'FORCE_STEP_BODY');
  await page.keyboard.press('Shift+F8');
  await activeTab(page, /ShortcutCallSites\.java/).waitFor({ timeout: 15000 });
  const returned = await stoppedLine(page, /FORCE_CALL_GATE|AFTER_FORCE_GATE/);
  if (returned.includes('FORCE_CALL_GATE')) await page.keyboard.press('F8');
  await stoppedLine(page, 'AFTER_FORCE_GATE');
  await page.keyboard.press('F7');
  await stoppedLine(page, 'STILL_FILTERED');
  step('Paused Java editor → Alt+Shift+F7', 'Entered the filtered Java class for one step and verified F7 skipped it before and after.');
}

module.exports = { seedJavaKeymapFixture, seedJavaSmartStepFixture, exerciseTestNavigation,
  exerciseJavaExistingKeys, exerciseJavaMethodNavigation, exerciseJavaEvaluate, exerciseJavaQuickDebug, exerciseJavaSmartStep, exerciseJavaForceStep,
  seedExtractionShortcutFixture, exerciseExtractionShortcut, seedRefactoringShortcutFixture, exerciseRefactoringShortcuts };
