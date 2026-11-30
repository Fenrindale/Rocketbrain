'use strict';

const assert = require('node:assert/strict');
const { execFile, spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { promisify } = require('node:util');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

assert.equal(process.platform, 'win32');
assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
assert.equal(process.env.GITHUB_ACTIONS, 'true');
const root = fs.realpathSync(process.argv[2]);
assert.equal(path.relative(fs.realpathSync(process.env.RUNNER_TEMP), root), 'rb-clip');
const { chromium } = require(path.join(root, 'browser/node_modules/playwright-core'));
const exec = promisify(execFile);
const app = path.join(root, 'installed');
const product = require(path.join(app, 'resources/app/product.json')).rocketbrainDesktop;
const sha256 = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
assert.equal(product.version, '0.18.0');
assert.equal(sha256(path.join(app, 'resources/app/extensions/rocketbrain/dist/extension.js')),
  '7f1b13f4e3a82e0a776ab8daadd69a719212e45275b58a86fb583961b30f6842');
assert.equal(sha256(path.join(app, 'resources/app/out/vs/workbench/workbench.desktop.main.js')),
  '56c9b0d49c0a44f09cc9f504c15faec93cecb888213f1b567daaa1c6c4d43385');

const project = path.join(root, 'owned-workspace');
const profile = path.join(root, 'profile');
const srcFile = 'owned source.txt', destFile = 'owned target.txt';
const copy = 'rbOwnedSystemCopy', cut = 'rbOwnedSystemCut', target = 'Owned destination ';
const title = page => page.locator('[id="workbench.parts.titlebar"] .rb-workbench-header');
const steps = [], failures = [];
fs.mkdirSync(path.join(project, '.vscode'), { recursive: true });
fs.writeFileSync(path.join(project, srcFile), copy + '\n' + cut + '\n', { flag: 'wx' });
fs.writeFileSync(path.join(project, destFile), target + '\n', { flag: 'wx' });
fs.writeFileSync(path.join(project, '.vscode/settings.json'), JSON.stringify({
  'window.customMenuBarAltFocus': false, 'workbench.startupEditor': 'none',
  'workbench.secondarySideBar.defaultVisibility': 'hidden', 'rocketbrain.java.enabled': false
}));

async function until(poll, description, timeout = 12000) {
  const end = Date.now() + timeout;
  do {
    const result = await poll();
    if (result) return result;
    await delay(125);
  } while (Date.now() < end);
  throw Error(description);
}

async function clipboard(command, value) {
  const { stdout } = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', command], {
    windowsHide: true, timeout: 10000, env: { ...process.env, RB_OWNED_CLIPBOARD_TEXT: value }
  });
  return stdout.trimEnd();
}

async function ownsClipboard(value, windowsPath = false) {
  const comparison = windowsPath ? '-ieq' : '-ceq';
  return (await clipboard('[Console]::Write((Get-Clipboard -Raw) ' + comparison + ' $env:RB_OWNED_CLIPBOARD_TEXT)', value)) === 'True';
}

async function setClipboard(value, rich) {
  await clipboard(rich ? [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$data = [Windows.Forms.DataObject]::new()',
    '$data.SetData([Windows.Forms.DataFormats]::UnicodeText, $env:RB_OWNED_CLIPBOARD_TEXT)',
    '$data.SetData([Windows.Forms.DataFormats]::Html, "<i>Owned HTML witness</i>")',
    '[Windows.Forms.Clipboard]::SetDataObject($data, $true, 6, 50)',
    'if (![Windows.Forms.Clipboard]::ContainsData([Windows.Forms.DataFormats]::Html)) { throw "Missing HTML format" }'
  ].join('; ') : 'Set-Clipboard -Value $env:RB_OWNED_CLIPBOARD_TEXT', value);
  assert.equal(await ownsClipboard(value), true, 'The owned clipboard write did not round-trip.');
}

async function editorText(page, text) {
  await page.waitForFunction(text => [...document.querySelectorAll('[id="workbench.parts.editor"] .monaco-editor.focused .view-line')]
    .some(line => line.textContent.replaceAll('\u00a0',' ') === text), text, { timeout: 10000 });
}

async function selectText(page, text) {
  await placeCursor(page, text, 0);
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  await page.locator('[id="workbench.parts.statusbar"]').getByText(new RegExp('\\(' + text.length + ' selected\\)'))
    .first().waitFor({ timeout: 10000 });
}

async function prove(page, mode, ids) {
  await title(page).getByRole('button', { name: mode + ' Mode', exact: true }).click({ timeout: 15000 });
  for (let attempt = 0; attempt < 2; attempt++) {
    try { await openSqlFixture(page, srcFile); break; }
    catch (error) {
      if (error.name !== 'TimeoutError' || attempt) throw error;
      await page.keyboard.press('Escape');
    }
  }
  const trials = [
    [ids[0], 'Ctrl+X', async () => {
      await openSqlFixture(page, srcFile);
      await selectText(page, cut);
      await page.keyboard.press('Control+x');
      await page.locator('.monaco-editor.focused .view-line').filter({ hasText: cut }).waitFor({ state: 'hidden' });
      await until(() => ownsClipboard(cut), 'The Windows clipboard did not contain the exact cut selection.');
      await page.keyboard.press('Control+z');
      await editorText(page, cut);
    }],
    [ids[1], 'Ctrl+C', async () => {
      await openSqlFixture(page, srcFile);
      await selectText(page, copy);
      await page.keyboard.press('Control+c');
      await until(() => ownsClipboard(copy), 'The Windows clipboard did not contain the exact copied selection.');
    }],
    ...[[ids[2], 'Ctrl+V', 'Control+v', false], [ids[3], 'Ctrl+Alt+Shift+V', 'Control+Alt+Shift+v', true]]
      .map(([id, label, key, rich]) => [id, label, async () => {
        const text = rich ? 'rbOwnedPlainWitness' : 'rbOwnedExternalPaste';
        await setClipboard(text, rich);
        await openSqlFixture(page, destFile);
        await placeCursor(page, target, 0);
        await page.keyboard.press('End');
        await page.keyboard.press(key);
        await editorText(page, target + text);
        await page.keyboard.press('Control+z');
        await editorText(page, target);
      }]),
    [ids[4], 'Ctrl+Shift+C', async () => {
      await openSqlFixture(page, srcFile);
      await placeCursor(page, copy, 0);
      await page.keyboard.press('Control+Shift+c');
      await until(() => ownsClipboard(path.join(project, srcFile), true), 'The Windows clipboard did not contain the exact active file path.');
    }]
  ];
  for (const [id, key, action] of trials) {
    try {
      await setClipboard('rbOwnedBefore' + id, false);
      await action();
      steps.push({ id, action: mode + ' editor → ' + key, systemClipboard: true });
    } catch (error) {
      failures.push(id + ' ' + error.message.split('\n')[0]);
    }
  }
}

(async () => {
  let endpoint, page, browser;
  const child = spawn(path.join(app, 'Rocketbrain.exe'), [project, '--new-window', '--user-data-dir=' + profile,
    '--extensions-dir=' + path.join(root, 'extensions'), '--shared-data-dir=' + path.join(root, 'shared'),
    '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--disable-updates', '--disable-telemetry',
    '--disable-gpu', '--proxy-server=http://127.0.0.1:9', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0'], { windowsHide: true });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => {
    endpoint ||= data.toString().match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  });
  try {
    await until(() => endpoint, 'The isolated installed window did not start.', 60000);
    browser = await chromium.connectOverCDP(endpoint);
    page = await until(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages()) if (await title(candidate).count()) return candidate;
    }, 'The native Rocketbrain workbench did not render.', 60000);
    await page.bringToFront();
    await prove(page, 'Java', ['I020','I021','I022','I023','I025']);
    await prove(page, 'Database', ['D017','D018','D019','D020','D022']);
  } catch (error) {
    failures.push(error.message.split('\n')[0]);
  } finally {
    if (page) await page.keyboard.press('Alt+F4').catch(() => {});
    if (child.exitCode === null) await until(() => child.exitCode !== null, 'The owned app did not quit.', 5000)
      .catch(() => exec('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }).catch(() => {}));
    await browser?.close().catch(() => {});
    fs.writeFileSync(path.join(root, 'receipt.json'), JSON.stringify({ build: product.version,
      executionEnvironment: 'github-hosted Windows', bundledVsixSha256: product.extensionVsixSha256, steps, failures }, null, 2) + '\n');
  }
  assert.deepEqual(failures, []);
})().catch(error => { console.error(error); process.exitCode = 1; });
