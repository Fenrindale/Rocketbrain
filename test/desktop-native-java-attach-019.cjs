'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { processFixture, fixtureJvm } = require('./helpers/java-debug-process-fixture');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const className = 'RocketbrainOwnedAttach019';
const file = className + '.java';
const fixture = processFixture('dev.rocketbrain', className);
const proofLabels = { I014: 'Owned local Java process → Ctrl+Alt+F5' };
const sourceFile = project => path.join(project, 'src', 'main', 'java', 'dev', 'rocketbrain', file);

function seedJavaAttach(project) {
  fs.writeFileSync(sourceFile(project), fixture.source, { flag: 'wx' });
}

async function exerciseJavaAttach(page, step, project) {
  const home = fs.realpathSync(process.env.RB_DESKTOP_JAVA_HOME);
  const classes = path.join(project, 'owned-attach-output-019');
  fs.mkdirSync(classes);
  execFileSync(path.join(home, 'bin', 'javac.exe'), ['-g', '-encoding', 'UTF-8', '-d', classes, sourceFile(project)],
    { cwd: project, windowsHide: true, timeout: 20000 });
  const target = fixtureJvm(path.join(home, 'bin', 'java.exe'), project, fixture.mainClass, [classes]);
  try {
    const port = await target.readyPort();
    assert.ok(Number.isSafeInteger(port) && port > 1024);
    await openSqlFixture(page, file);
    await placeCursor(page, 'PICKER_BREAKPOINT', 1);
    await page.keyboard.press('Control+F8');
    await page.keyboard.press('Control+Alt+F5');
    const list = page.locator('.quick-input-widget:visible').first();
    await list.getByText('Attach to Local Java Process', { exact: true }).waitFor({ timeout: 50000 });
    const offer = list.locator('.monaco-list-row').filter({ has: page.getByText('PID ' + target.target.pid, { exact: true }) });
    await offer.getByText('127.0.0.1:' + port, { exact: true }).first().waitFor({ timeout: 12000 });
    await offer.click({ timeout: 12000 });
    await list.waitFor({ state: 'hidden', timeout: 10000 });
    await page.waitForFunction(line => {
      const workbench = document.getElementById('workbench.parts.editor');
      const row = [...(workbench?.querySelectorAll('.monaco-editor .view-line') ?? [])]
        .find(element => element.textContent.includes('PICKER_BREAKPOINT'));
      const box = row?.getBoundingClientRect();
      const y = box && (box.top + box.bottom) / 2;
      const marker = row?.closest('.monaco-editor')?.querySelector('.debug-top-stack-frame-line')?.getBoundingClientRect();
      return marker && marker.top <= y && y < marker.bottom &&
        document.getElementById('workbench.parts.statusbar')?.textContent.includes('Ln ' + line + ',');
    }, fixture.line, { timeout: 40000 });
    assert.doesNotMatch(target.output(), /DEBUG_FIXTURE_RESUMED:73/u);
    await page.keyboard.press('Control+F2');
    await page.locator('.debug-toolbar:visible').waitFor({ state: 'hidden', timeout: 15000 });
    const limit = Date.now() + 10000;
    while (!target.output().includes('DEBUG_FIXTURE_RESUMED:73') && Date.now() < limit) await delay(100);
    assert.match(target.output(), /DEBUG_FIXTURE_RESUMED:73/u);
    assert.equal(target.ended(), false);
    step(proofLabels.I014, 'Selected the started loopback Java process by exact PID and port, stopped at its source breakpoint, and confirmed it resumed and stayed alive after detach.');
  } finally { await target.leave(); }
}

module.exports = { seedJavaAttach, exerciseJavaAttach, proofLabels };
