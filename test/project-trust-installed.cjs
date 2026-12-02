'use strict';

// Exercise the installed Desktop's project trust flow in a disposable profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');

const [executable, evidenceParent, mode = 'cancel'] = process.argv.slice(2);
assert.ok(executable && evidenceParent && ['cancel', 'safe', 'trust'].includes(mode),
  'Usage: node test/project-trust-installed.cjs <Rocketbrain.exe> <evidence directory> [cancel|safe|trust]');
const exe = fs.realpathSync(executable);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');
fs.mkdirSync(evidenceParent, { recursive: true });
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(evidenceParent), 'project-trust-' + mode + '-'));
const profile = path.join(evidence, 'profile');
const project = path.join(evidence, 'project');
const driver = path.join(evidence, 'driver');
const monitor = path.join(evidence, 'monitor.json');
const request = path.join(evidence, 'request');
const resultFile = path.join(evidence, 'result.json');
const quit = path.join(evidence, 'quit');
const nativeProbe = path.join(evidence, 'native-dialog.ps1');
for (const folder of [path.join(profile, 'User'), driver]) fs.mkdirSync(folder, { recursive: true });
fs.cpSync(path.join(__dirname, 'fixtures/java/maven'), project, {
  recursive: true, filter: file => path.basename(file) !== 'target'
});
assert.ok(fs.existsSync(path.join(project, 'pom.xml')), 'Expected a single-POM Maven fixture.');
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
  'security.workspace.trust.enabled': true,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none'
}, null, 2));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'project-trust-driver', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs',
  activationEvents: ['onStartupFinished']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), [
  "const fs = require('node:fs');",
  "const vscode = require('vscode');",
  "exports.activate = context => {",
  "  const bootId = Date.now();",
  "  let busy = false;",
  "  const timer = setInterval(async () => {",
  "    if (fs.existsSync(process.env.RB_TRUST_QUIT)) {",
  "      clearInterval(timer);",
  "      await vscode.commands.executeCommand('workbench.action.quit');",
  "      return;",
  "    }",
  "    if (busy) return;",
  "    busy = true;",
  "    try {",
  "      const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');",
  "      const state = { bootId, at: Date.now(),",
  "        folders: (vscode.workspace.workspaceFolders || []).map(item => item.uri.fsPath),",
  "        isTrusted: vscode.workspace.isTrusted,",
  "        extensionActive: Boolean(extension && extension.isActive),",
  "        javaState: extension && extension.isActive ? extension.exports.java.getState().state : null };",
  "      fs.writeFileSync(process.env.RB_TRUST_MONITOR + '.tmp', JSON.stringify(state));",
  "      fs.renameSync(process.env.RB_TRUST_MONITOR + '.tmp', process.env.RB_TRUST_MONITOR);",
  "      if (fs.existsSync(process.env.RB_TRUST_REQUEST)) {",
  "        fs.renameSync(process.env.RB_TRUST_REQUEST, process.env.RB_TRUST_REQUEST + '.received');",
  "        try {",
  "          const result = await vscode.commands.executeCommand('rocketbrain.java.openProject',",
  "            { uri: vscode.Uri.file(process.env.RB_TRUST_PROJECT), openInNewWindow: false });",
  "          fs.writeFileSync(process.env.RB_TRUST_RESULT, JSON.stringify({ result }));",
  "        } catch (error) {",
  "          fs.writeFileSync(process.env.RB_TRUST_RESULT,",
  "            JSON.stringify({ error: error.stack || String(error) }));",
  "        }",
  "      }",
  "    } catch (error) {",
  "      fs.writeFileSync(process.env.RB_TRUST_MONITOR,",
  "        JSON.stringify({ error: error.stack || String(error) }));",
  "    } finally { busy = false; }",
  "  }, 400);",
  "  context.subscriptions.push({ dispose: () => clearInterval(timer) });",
  "};"
].join('\n'));
fs.writeFileSync(nativeProbe, [
  'param([int]$TargetPid, [string]$Action = "inspect")',
  '$source = @"',
  'using System;',
  'using System.Text;',
  'using System.Runtime.InteropServices;',
  'public static class NativeTrustProbe {',
  ' public delegate bool EnumProc(IntPtr handle, IntPtr context);',
  ' [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback, IntPtr context);',
  ' [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr handle, EnumProc callback, IntPtr context);',
  ' [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr handle, out uint pid);',
  ' [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr handle);',
  ' [DllImport("user32.dll")] public static extern int GetClassName(IntPtr handle, StringBuilder text, int length);',
  ' [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr handle, StringBuilder text, int length);',
  ' [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr handle, uint message, IntPtr wParam, IntPtr lParam);',
  '}',
  '"@',
  'Add-Type -TypeDefinition $source -ErrorAction Stop',
  '$script:dialogs = [System.Collections.Generic.List[object]]::new()',
  '$windowCallback = [NativeTrustProbe+EnumProc] { param($handle, $context)',
  '  $windowPid = [uint32]0',
  '  [void][NativeTrustProbe]::GetWindowThreadProcessId($handle, [ref]$windowPid)',
  '  if ($windowPid -ne $TargetPid -or -not [NativeTrustProbe]::IsWindowVisible($handle)) { return $true }',
  '  $class = [System.Text.StringBuilder]::new(128)',
  '  $title = [System.Text.StringBuilder]::new(256)',
  '  [void][NativeTrustProbe]::GetClassName($handle, $class, 128)',
  '  [void][NativeTrustProbe]::GetWindowText($handle, $title, 256)',
  '  if ($class.ToString() -ne "#32770" -or $title.ToString() -ne "Rocketbrain") { return $true }',
  '  $buttons = [System.Collections.Generic.List[object]]::new()',
  '  $buttonCallback = [NativeTrustProbe+EnumProc] { param($button, $ignored)',
  '    $buttonClass = [System.Text.StringBuilder]::new(128)',
  '    $buttonText = [System.Text.StringBuilder]::new(256)',
  '    [void][NativeTrustProbe]::GetClassName($button, $buttonClass, 128)',
  '    [void][NativeTrustProbe]::GetWindowText($button, $buttonText, 256)',
  '    if ($buttonClass.ToString() -eq "Button") {',
  '      $buttons.Add([pscustomobject]@{ handle = $button.ToInt64(); text = $buttonText.ToString() })',
  '    }',
  '    return $true',
  '  }',
  '  [void][NativeTrustProbe]::EnumChildWindows($handle, $buttonCallback, [IntPtr]::Zero)',
  '  $script:dialogs.Add([pscustomobject]@{ handle = $handle.ToInt64(); title = $title.ToString(); buttons = @($buttons.ToArray()) })',
  '  return $true',
  '}',
  '[void][NativeTrustProbe]::EnumWindows($windowCallback, [IntPtr]::Zero)',
  '$target = $script:dialogs | Where-Object {',
  '  ($_.buttons.text -contains "Continue") -and ($_.buttons.text -contains "Open Java Setup") -and',
  '  ($_.buttons.text -contains "Cancel") } | Select-Object -First 1',
  '$clicked = $false',
  'if ($Action -eq "cancel" -and $target) {',
  '  $button = $target.buttons | Where-Object { $_.text -eq "Cancel" } | Select-Object -First 1',
  '  [void][NativeTrustProbe]::SendMessage([IntPtr]$button.handle, 0xF5, [IntPtr]::Zero, [IntPtr]::Zero)',
  '  $clicked = $true',
  '}',
  '[pscustomobject]@{ dialogs = @($script:dialogs.ToArray()); found = [bool]$target; clicked = $clicked } | ConvertTo-Json -Depth 6 -Compress'
].join('\n'));

const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  name !== 'ELECTRON_RUN_AS_NODE' && !/^(GIT_|ROCKETBRAIN_)/i.test(name)));
Object.assign(env, {
  RB_TRUST_PROJECT: project,
  RB_TRUST_MONITOR: monitor,
  RB_TRUST_REQUEST: request,
  RB_TRUST_RESULT: resultFile,
  RB_TRUST_QUIT: quit,
  GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0'
});
const readJson = file => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
function inspectNativeDialog(pid, action = 'inspect') {
  const output = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass',
    '-File', nativeProbe, '-TargetPid', String(pid), '-Action', action], {
    encoding: 'utf8', timeout: 15000, windowsHide: true
  });
  return JSON.parse(output);
}
async function waitFor(probe, milliseconds, message) {
  const deadline = Date.now() + milliseconds;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value) return value;
    await delay(250);
  }
  throw Error(message);
}
function capture(page, name) {
  return page.screenshot({ path: path.join(evidence, name + '.png') });
}
async function main() {
  console.log('Evidence: ' + evidence);
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir',
    'agents-extensions-dir', 'agent-plugins-dir', 'extensions-download-dir']
    .map(name => '--' + name + '=' + path.join(evidence, name));
  const child = spawn(exe, ['--new-window', '--user-data-dir=' + profile, ...isolated,
    '--extensionDevelopmentPath=' + driver, '--disable-updates', '--disable-telemetry',
    '--disable-gpu', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'],
  { windowsHide: true, env });
  let endpoint, exit, browser, page, output = '';
  const onData = data => {
    output = (output + data).slice(-16000);
    endpoint ||= output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', onData);
  child.on('error', error => { exit = { error: error.message }; });
  child.on('exit', code => { exit = { code }; });
  try {
    await waitFor(() => endpoint || exit, 90000, 'Desktop did not expose DevTools.');
    if (exit) throw Error('Desktop exited during startup: ' + JSON.stringify(exit));
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages()) {
        if (await candidate.locator('.rb-workbench-tool-rail:visible').count()) return candidate;
      }
    }, 90000, 'Desktop workbench did not appear.');
    const importSettings = page.getByRole('dialog', { name: 'Import Settings' });
    if (await importSettings.count()) {
      await importSettings.getByRole('button', { name: 'Skip Import' }).click();
      await importSettings.waitFor({ state: 'hidden' });
    } else {
      const overlay = page.locator('.rb-first-run-backdrop:visible');
      if (await overlay.count()) await overlay.getByRole('button', { name: /Skip Import/i }).click();
    }
    const initial = await waitFor(() => {
      const state = readJson(monitor);
      return state?.bootId && state.folders?.length === 0 && state;
    }, 30000, 'The isolated empty window driver did not activate.');
    assert.notEqual(initial.javaState, 'running', 'Java engine was running before project selection.');
    fs.writeFileSync(request, '');
    const dialog = page.getByRole('dialog', { name: "Trust and Open Project 'project'?" });
    await dialog.waitFor({ state: 'visible', timeout: 30000 });
    const title = (await dialog.locator('h2').textContent()).trim();
    assert.equal(title, "Trust and Open Project 'project'?");
    const buttons = await dialog.getByRole('button').allTextContents();
    for (const label of ['Trust Project', 'Preview in Safe Mode', "Don't Open"]) {
      assert.ok(buttons.includes(label), 'Missing installed button ' + label);
    }
    const checks = dialog.locator('input[type=checkbox]');
    assert.equal(await checks.count(), 2);
    assert.equal(await checks.nth(0).isChecked(), false, 'Parent trust must be opt-in.');
    assert.equal(await checks.nth(1).isChecked(), false, 'Defender option must be opt-in.');
    assert.equal(await checks.nth(1).isDisabled(), true, 'Unavailable Defender option must be disabled.');
    await capture(page, 'trust-dialog');
    const before = { title, buttons, parentChecked: false, defenderChecked: false,
      defenderDisabled: true, initial };
    if (mode === 'cancel') {
      await dialog.getByRole('button', { name: "Don't Open" }).click();
      await dialog.waitFor({ state: 'hidden' });
      const done = await waitFor(() => readJson(resultFile), 15000,
        'Open Project command did not return after cancellation.');
      assert.deepEqual(done.result && { status: done.result.status, step: done.result.step },
        { status: 'cancelled', step: 'trust' });
      const after = await waitFor(() => {
        const state = readJson(monitor);
        return state?.at > initial.at && state;
      }, 5000, 'No monitor state after cancellation.');
      assert.deepEqual(after.folders, [], 'Cancel unexpectedly opened the project.');
      assert.notEqual(after.javaState, 'running', 'Cancel unexpectedly started the Java engine.');
      fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({ mode, before, after, done }, null, 2));
      console.log('PASS cancel: dialog controls, no folder open, no Java engine');
    } else if (mode === 'safe') {
      await dialog.getByRole('button', { name: 'Preview in Safe Mode' }).click();
      await dialog.waitFor({ state: 'hidden', timeout: 15000 });
      const after = await waitFor(() => {
        const state = readJson(monitor);
        return state?.folders?.some(folder => path.resolve(folder).toLowerCase() === project.toLowerCase()) && state;
      }, 60000, 'Safe Mode did not open the fixture folder.');
      assert.equal(after.isTrusted, false, 'Safe Mode folder is unexpectedly trusted.');
      assert.notEqual(after.javaState, 'running', 'Safe Mode started the Java engine.');
      await capture(page, 'safe-mode');
      fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({ mode, before, after, done: readJson(resultFile) }, null, 2));
      console.log('PASS safe: folder open in Restricted Mode, no Java engine');
    } else {
      await dialog.getByRole('button', { name: 'Trust Project' }).click();
      await dialog.waitFor({ state: 'hidden', timeout: 15000 });
      await delay(1200);
      const diagnostics = {
        bodyText: (await page.locator('body').innerText()).slice(-8000),
        dialogs: await page.locator('[role="dialog"], .monaco-dialog-box').evaluateAll(elements =>
          elements.map(element => ({ role: element.getAttribute('role'),
            ariaLabel: element.getAttribute('aria-label'), text: element.textContent.slice(0, 1500) }))),
        pages: await Promise.all(browser.contexts().flatMap(context => context.pages())
          .map(async candidate => ({ url: candidate.url(), title: await candidate.title().catch(() => '') })))
      };
      fs.writeFileSync(path.join(evidence, 'after-trust-dom.json'), JSON.stringify(diagnostics, null, 2));
      await capture(page, 'after-trust');
      const review = await waitFor(() => {
        const state = inspectNativeDialog(child.pid);
        return state.found && state;
      }, 15000, 'The native Review Java project import dialog did not appear.');
      fs.writeFileSync(path.join(evidence, 'native-review.json'), JSON.stringify(review, null, 2));
      const after = await waitFor(() => {
        const state = readJson(monitor);
        return state?.at > initial.at && state.isTrusted && state;
      }, 15000, 'Trust action did not make the window trusted.');
      assert.deepEqual(after.folders, [], 'Review phase should precede folder opening.');
      const cancelled = inspectNativeDialog(child.pid, 'cancel');
      assert.equal(cancelled.clicked, true, 'Could not cancel the native import review dialog.');
      const done = await waitFor(() => readJson(resultFile), 15000,
        'Import command did not return after review cancellation.');
      assert.equal(done.result?.step, 'review');
      fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({
        mode, before, after, review, cancelled, done
      }, null, 2));
      console.log('PASS trust: review shown after Trust Project, folder not yet opened');
    }
  } catch (error) {
    fs.writeFileSync(path.join(evidence, 'failure.json'), JSON.stringify({
      mode, message: error.stack || String(error), monitor: readJson(monitor),
      result: readJson(resultFile), output
    }, null, 2));
    if (page && !page.isClosed()) await capture(page, 'failure').catch(() => {});
    throw error;
  } finally {
    fs.writeFileSync(quit, '');
    await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(15000)]);
    if (child.exitCode === null) child.kill();
    if (browser) await browser.close().catch(() => {});
  }
}
main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
