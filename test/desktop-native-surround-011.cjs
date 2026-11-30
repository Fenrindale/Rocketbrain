'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { placeCursor, openSqlFixture } = require('./desktop-native-declaration-usage.cjs');

const fixtures = {
  Java: {
    name: 'SurroundFixture011.java', marker: 'rb_java_surround_011',
    lines: ['class SurroundFixture011 {', '  void run() {', '    System.out.println("rb_java_surround_011");', '  }', '}'],
    surround: ['try / catch', 'try {\n      System.out.println("rb_java_surround_011");\n    } catch (Exception exception) {'],
    intention: ['Surround with do / while', 'do {\n      System.out.println("rb_java_surround_011");\n    } while (false);']
  },
  Database: {
    name: 'surround-fixture-011.sql', marker: 'rb_sql_surround_011',
    lines: ['SELECT 47 AS rb_sql_surround_011;'],
    surround: ['SELECT from subquery', 'SELECT * FROM (\n  SELECT 47 AS rb_sql_surround_011\n) AS subquery;'],
    intention: ['Surround with Common table expression (CTE)', 'WITH cte AS (\n  SELECT 47 AS rb_sql_surround_011\n)\nSELECT * FROM cte;']
  }
};
const picker = page => page.locator('.quick-input-widget:visible').first();
const advanced = {
  name: 'SurroundAdvancedShortcut.java',
  lines: [
    'package dev.rocketbrain;',
    'final class SurroundAdvancedShortcut {',
    '    void exercise() {',
    '        StringBuilder trace = new StringBuilder();',
    '        int amount = 17;',
    '        trace.append(amount);',
    '        trace.append("runnable proof");',
    '        Object candidate = "value";',
    '        trace.append(candidate);',
    '    }',
    '}', ''
  ]
};

function seedSurroundFixture(project) {
  for (const fixture of Object.values(fixtures)) {
    fs.writeFileSync(path.join(project, fixture.name), fixture.lines.join('\n') + '\n', { flag: 'wx' });
  }
  fs.writeFileSync(path.join(project,'src','main','java','dev','rocketbrain',advanced.name),advanced.lines.join('\n'),{flag:'wx'});
}

async function visibleSource(page, source) {
  await page.waitForFunction(expected => {
    const lines = [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor .view-lines .view-line')]
      .filter(line => line.getBoundingClientRect().height > 0)
      .map(line => line.textContent.replace(/\s+/g, ' ').trim());
    return lines.some((_line, index) => expected.every((line, offset) => lines[index + offset]?.includes(line)));
  }, source.split('\n').map(line => line.replace(/\s+/g, ' ').trim()), { timeout: 10000 });
}

async function exerciseDesktopSurround(page, mode, step) {
  if (mode === 'Java' && process.env.RB_DESKTOP_SMOKE_SURROUND_ADVANCED_ONLY === '1') return exerciseAdvancedJava(page, step);
  const { name, marker, lines, surround, intention } = fixtures[mode];
  await openSqlFixture(page, name);

  await placeCursor(page, marker, 0);
  await page.keyboard.press('Control+Alt+t');
  await picker(page).getByText(surround[0], { exact: true }).click({ timeout: 10000 });
  await visibleSource(page, surround[1]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await visibleSource(page, lines.join('\n'));
  step(`${mode} editor → Ctrl+Alt+T`, `Selected ${surround[0]} from the popup and verified the applied surround and undo.`);

  await placeCursor(page, marker, 0);
  await page.keyboard.press('Alt+Enter');
  const action = page.locator('.action-widget:visible').getByText(intention[0], { exact: true });
  await action.click({ timeout: 12000 });
  await visibleSource(page, intention[1]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await visibleSource(page, lines.join('\n'));
  step(`${mode} editor → Alt+Enter`, `Applied the ${intention[0]} code action from the caret and verified undo.`);
  if (mode === 'Java') await exerciseAdvancedJava(page,step);
}

async function exerciseAdvancedJava(page,step) {
  await openSqlFixture(page,advanced.name);
  const javaStatus=page.locator('[id="workbench.parts.statusbar"]');
  await javaStatus.getByText(/Rocketbrain Java[^\n]*Ready/i).first().waitFor({timeout:70000});
  async function wrap(label,expected) {
    await page.keyboard.press('Control+Alt+t');
    await picker(page).getByText(label,{exact:true}).first().click({timeout:45000});
    await visibleSource(page,expected);
  }
  async function undo() {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await visibleSource(page,advanced.lines.slice(2,10).join('\n'));
  }
  await placeCursor(page,'amount = 17',0);
  await wrap('try / catch / finally','int amount = 0;\ntry {\namount = 17;\n} catch (Exception exception) {\n' +
    'throw new RuntimeException(exception);\n} finally {\n// Clean up\n}\ntrace.append(amount);');
  await undo();
  step('Java local declaration → Ctrl+Alt+T','Kept the local variable visible after a try/catch/finally surround and verified the original source on Undo.');

  await placeCursor(page,'runnable proof',0);
  await wrap('Runnable','java.lang.Runnable task = () -> {\ntrace.append("runnable proof");\n};');
  await undo();
  step('Java Runnable → Ctrl+Alt+T','Wrapped the statement in a Runnable with its local reference and verified Undo.');

  await placeCursor(page,'runnable proof',0);
  await wrap('Folding region comments','//region Code\ntrace.append("runnable proof");\n//endregion');
  await undo();
  step('Java folding region → Ctrl+Alt+T','Inserted the Java folding markers around the selected statement and verified Undo.');

  async function selectCandidate() {
    await page.keyboard.press('Control+g');
    await picker(page).locator('input').first().waitFor({timeout:10000});
    const row=advanced.lines.findIndex(line=>line.includes('trace.append(candidate)'));
    await page.keyboard.insertText(String(row+1)+':'+String(advanced.lines[row].indexOf('candidate')+1));
    await page.keyboard.press('Enter');
    await picker(page).waitFor({state:'hidden',timeout:10000});
    for (let offset=0;offset<'candidate'.length;offset++) await page.keyboard.press('Shift+ArrowRight');
  }
  for (const [label,expected] of [
    ['(expr)','trace.append((candidate));'],
    ['((Type) expr)','trace.append(((java.lang.Object) candidate));'],
    ['!(expr instanceof Type)','trace.append(!(candidate instanceof java.lang.Object));']
  ]) {
    await selectCandidate();
    await wrap(label,expected);
    await undo();
  }
  step('Java expression → Ctrl+Alt+T','Applied and undid parentheses, the attributed cast and a negated instanceof check on the same selected Java value.');
}

module.exports = { seedSurroundFixture, exerciseDesktopSurround };
