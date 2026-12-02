'use strict';

// Drive the installed Desktop's Home Clone flow against a disposable local Git remote.
// RB_CLONE_PRIVATE_SOURCE enables a bounded, read-only remote fixture supplied outside this repository.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn, execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');

const [executable, evidenceParent] = process.argv.slice(2);
assert.ok(executable && evidenceParent,
  'Usage: node test/clone-installed.cjs <installed Rocketbrain.exe> <evidence directory>');
const exe = fs.realpathSync(executable);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const installedProduct = JSON.parse(fs.readFileSync(path.join(path.dirname(exe), 'resources', 'app', 'product.json'), 'utf8'));
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');
fs.mkdirSync(evidenceParent, { recursive: true });
const privateSourceInput = process.env.RB_CLONE_PRIVATE_SOURCE;
let privateSource;
if (privateSourceInput) {
  try { privateSource = fs.realpathSync(privateSourceInput); }
  catch { throw Error('The private fixture checkout is unavailable.'); }
}
const privateMode = Boolean(privateSource);
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(evidenceParent),
  privateMode ? 'clone-private-' : 'clone-local-'));
const source = path.join(evidence, 'source');
const remote = path.join(evidence, 'remote.git');
const destination = path.join(evidence, 'cloned');
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const monitor = path.join(evidence, 'monitor.json');
const quit = path.join(evidence, 'quit');
const probe = path.join(evidence, 'native-dialog.ps1');
for (const folder of [path.join(profile, 'User'), driver]) fs.mkdirSync(folder, { recursive: true });
function gitRead(cwd, ...args) {
  try {
    return execFileSync('git', ['-C', cwd, ...args], {
      encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000
    }).trim();
  } catch { throw Error('Private fixture Git metadata could not be read.'); }
}
let remoteUrl;
if (privateMode) {
  assert.ok(fs.existsSync(path.join(privateSource, '.git')), 'The private fixture must be an existing checkout.');
  remoteUrl = gitRead(privateSource, 'remote', 'get-url', 'origin');
  if (/^https:\/\//i.test(remoteUrl)) {
    let parsed;
    try { parsed = new URL(remoteUrl); }
    catch { throw Error('The private fixture remote is invalid.'); }
    assert.ok(!parsed.username && !parsed.password && !parsed.search && !parsed.hash,
      'The fixture remote must not embed credentials or URL parameters.');
  } else assert.ok(/^(?:ssh:\/\/git@|git@)[^\s]+$/i.test(remoteUrl),
    'The fixture remote must use HTTPS or SSH without embedded credentials.');
} else {
  fs.cpSync(path.join(__dirname, 'fixtures/java/maven'), source, {
    recursive: true, filter: file => path.basename(file) !== 'target'
  });
  const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
  function git(...args) {
    execFileSync('git', args, { cwd: source, env: gitEnv, windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'], timeout: 60000 });
  }
  git('init', '--quiet');
  git('config', 'user.name', 'Rocketbrain Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  git('add', '--all');
  git('commit', '--quiet', '-m', 'Disposable clone fixture');
  git('clone', '--quiet', '--bare', source, remote);
  assert.ok(fs.existsSync(path.join(remote, 'HEAD')));
  remoteUrl = pathToFileURL(remote).href;
}
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
  'security.workspace.trust.enabled': true,
  'telemetry.telemetryLevel': 'off', 'update.mode': 'none'
}, null, 2));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'clone-installed-driver', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs', activationEvents: ['onStartupFinished']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), [
  "const fs = require('node:fs');",
  "const vscode = require('vscode');",
  "exports.activate = context => {",
  "  const timer = setInterval(async () => {",
  "    if (fs.existsSync(process.env.RB_CLONE_QUIT)) {",
  "      clearInterval(timer);",
  "      await vscode.commands.executeCommand('workbench.action.quit');",
  "      return;",
  "    }",
  "    try {",
  "      const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');",
  "      const clone = extension?.isActive ? await vscode.commands.executeCommand('rocketbrain.cloneStatus') : null;",
  "      const tag = value => typeof value === 'string' && /^[a-z][a-z0-9-]{0,50}$/.test(value) ? value : null;",
  "      const report = { at: Date.now(), folders: (vscode.workspace.workspaceFolders || []).map(x => x.uri.fsPath),",
  "        isTrusted: vscode.workspace.isTrusted, extensionActive: !!extension?.isActive,",
  "        javaState: extension?.isActive ? extension.exports.java.getState().state : null,",
  "        clonePhase: tag(clone?.phase), cloneCode: tag(clone?.code),",
  "        cloneCategory: tag(clone?.diagnostic?.category),",
  "        cloneExitCode: Number.isInteger(clone?.diagnostic?.exitCode) ? clone.diagnostic.exitCode : null };",
  "      fs.writeFileSync(process.env.RB_CLONE_MONITOR + '.tmp', JSON.stringify(report));",
  "      fs.renameSync(process.env.RB_CLONE_MONITOR + '.tmp', process.env.RB_CLONE_MONITOR);",
  "    } catch (error) {",
  "      fs.writeFileSync(process.env.RB_CLONE_MONITOR, JSON.stringify({ error: 'Driver monitor failed.' }));",
  "    }",
  "  }, 500);",
  "  context.subscriptions.push({ dispose: () => clearInterval(timer) });",
  "};"
].join('\n'));
fs.writeFileSync(probe, [
  'param([int]$TargetPid, [string]$Action = "inspect")',
  '$source = @"',
  'using System; using System.Text; using System.Runtime.InteropServices;',
  'public static class NativeCloneProbe {',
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
  '$windowCallback = [NativeCloneProbe+EnumProc] { param($handle, $context)',
  '  $windowPid = [uint32]0',
  '  [void][NativeCloneProbe]::GetWindowThreadProcessId($handle, [ref]$windowPid)',
  '  if ($windowPid -ne $TargetPid -or -not [NativeCloneProbe]::IsWindowVisible($handle)) { return $true }',
  '  $class = [System.Text.StringBuilder]::new(128)',
  '  $title = [System.Text.StringBuilder]::new(256)',
  '  [void][NativeCloneProbe]::GetClassName($handle, $class, 128)',
  '  [void][NativeCloneProbe]::GetWindowText($handle, $title, 256)',
  '  if ($class.ToString() -ne "#32770" -or $title.ToString() -ne "Rocketbrain") { return $true }',
  '  $buttons = [System.Collections.Generic.List[object]]::new()',
  '  $buttonCallback = [NativeCloneProbe+EnumProc] { param($button, $ignored)',
  '    $buttonClass = [System.Text.StringBuilder]::new(128)',
  '    $buttonText = [System.Text.StringBuilder]::new(256)',
  '    [void][NativeCloneProbe]::GetClassName($button, $buttonClass, 128)',
  '    [void][NativeCloneProbe]::GetWindowText($button, $buttonText, 256)',
  '    if ($buttonClass.ToString() -eq "Button") {',
  '      $buttons.Add([pscustomobject]@{ handle = $button.ToInt64(); text = $buttonText.ToString() })',
  '    }',
  '    return $true',
  '  }',
  '  [void][NativeCloneProbe]::EnumChildWindows($handle, $buttonCallback, [IntPtr]::Zero)',
  '  $script:dialogs.Add([pscustomobject]@{ handle = $handle.ToInt64(); buttons = @($buttons.ToArray()) })',
  '  return $true',
  '}',
  '[void][NativeCloneProbe]::EnumWindows($windowCallback, [IntPtr]::Zero)',
  '$target = $script:dialogs | Where-Object {',
  '  ($_.buttons.text -contains "Continue") -and ($_.buttons.text -contains "Open Java Setup") -and',
  '  ($_.buttons.text -contains "Cancel") } | Select-Object -First 1',
  '$clicked = $false',
  'if ($Action -eq "continue" -and $target) {',
  '  $button = $target.buttons | Where-Object { $_.text -eq "Continue" } | Select-Object -First 1',
  '  [void][NativeCloneProbe]::SendMessage([IntPtr]$button.handle, 0xF5, [IntPtr]::Zero, [IntPtr]::Zero)',
  '  $clicked = $true',
  '}',
  '[pscustomobject]@{ found = [bool]$target; clicked = $clicked; buttons = @($target.buttons.text) } | ConvertTo-Json -Depth 5 -Compress'
].join('\n'));

const requiredEnvironment = new Set(['SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'PATH', 'PATHEXT',
  'COMSPEC', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'OS',
  'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS']);
const env = privateMode ? Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  requiredEnvironment.has(name.toUpperCase()))) : Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  name !== 'ELECTRON_RUN_AS_NODE' && !/^(GIT_|ROCKETBRAIN_)/i.test(name)));
Object.assign(env, { RB_CLONE_MONITOR: monitor, RB_CLONE_QUIT: quit, GIT_TERMINAL_PROMPT: '0' });
if (privateMode) env.GCM_INTERACTIVE = 'never';
else Object.assign(env, { GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1' });
const readMonitor = () => fs.existsSync(monitor) ? JSON.parse(fs.readFileSync(monitor, 'utf8')) : null;
async function waitFor(probeFn, milliseconds, message) {
  const deadline = Date.now() + milliseconds;
  while (Date.now() < deadline) {
    const value = await probeFn();
    if (value) return value;
    await delay(250);
  }
  throw Error(message);
}
function inspectNative(pid, action = 'inspect') {
  const output = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass',
    '-File', probe, '-TargetPid', String(pid), '-Action', action], {
    encoding: 'utf8', timeout: 15000, windowsHide: true
  });
  return JSON.parse(output);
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
  const rendererErrors = [];
  const onData = data => {
    output = (output + data).slice(-12000);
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
        if (await candidate.locator('.rb-home-project-actions:visible').count()) return candidate;
      }
    }, 90000, 'Desktop Home did not appear.');
    page.on('pageerror', error => rendererErrors.push(String(error)));
    const importSettings = page.getByRole('dialog', { name: 'Import Settings' });
    if (await importSettings.count()) {
      await importSettings.getByRole('button', { name: 'Skip Import' }).click();
      await importSettings.waitFor({ state: 'hidden' });
    }
    await waitFor(() => readMonitor()?.at, 30000, 'Extension driver did not activate.');
    await page.locator('.rb-home-project-actions').getByRole('button', { name: 'Clone' }).click();
    const dialog = page.getByRole('dialog', { name: 'Clone Repository' });
    await dialog.waitFor({ state: 'visible' });
    await delay(500);
    const markupSinkProbe = await page.evaluate(() => {
      const button = document.createElement('button');
      try { button.innerHTML = '<span></span>'; return 'allowed'; }
      catch (error) { return String(error); }
    });
    fs.writeFileSync(path.join(evidence, 'dialog-before-url.json'), JSON.stringify({
      text: await dialog.textContent(),
      inputs: await dialog.locator('input').evaluateAll(items => items.map(item =>
        ({ label: item.getAttribute('aria-label'), type: item.type }))),
      rendererErrors, markupSinkProbe
    }, null, 2));
    assert.equal(await dialog.getByRole('tab', { name: /Repository URL/ }).getAttribute('aria-selected'), 'true');
    await dialog.getByRole('textbox', { name: 'Clone into' }).waitFor({ state: 'visible', timeout: 5000 });
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    await dialog.getByRole('textbox', { name: 'URL', exact: true }).fill(remoteUrl);
    await dialog.getByRole('textbox', { name: 'Clone into' }).fill(destination);
    if (privateMode) {
      await dialog.getByRole('checkbox', { name: /Shallow clone with a history truncated to/ }).check();
      await dialog.getByRole('spinbutton', { name: 'Commits to clone' }).fill('1');
    }
    assert.equal(await dialog.getByRole('button', { name: 'Clone', exact: true }).isEnabled(), true);
    if (!privateMode) await page.screenshot({ path: path.join(evidence, 'form.png') });
    await dialog.getByRole('button', { name: 'Clone', exact: true }).click();
    const confirmOpen = dialog.getByText('Would you like to create a project from the cloned sources?');
    if (privateMode) {
      const outcome = await waitFor(async () => {
        if (await confirmOpen.isVisible().catch(() => false)) return 'confirmed';
        if (await dialog.locator('.rb-clone-status.rb-clone-error').isVisible().catch(() => false)) return 'failed';
      }, 300000, 'Enterprise clone did not reach a result.');
      if (outcome === 'failed') {
        await delay(750);
        throw Error('Enterprise clone returned to the form with a failure.');
      }
    } else await confirmOpen.waitFor({ timeout: 60000 });
    assert.ok(fs.existsSync(path.join(destination, '.git')));
    if (privateMode) {
      assert.ok(gitRead(destination, 'remote', 'get-url', 'origin') === remoteUrl,
        'The cloned remote does not match the existing private fixture.');
      assert.equal(gitRead(destination, 'rev-parse', 'HEAD'), gitRead(privateSource, 'rev-parse', 'HEAD'),
        'The cloned revision does not match the existing private fixture.');
      const trackedFiles = gitRead(destination, 'ls-files').split(/\r?\n/).filter(Boolean).length;
      const trackedJavaFiles = gitRead(destination, 'ls-files', '--', '*.java').split(/\r?\n/).filter(Boolean).length;
      await dialog.getByRole('button', { name: 'No', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      const summary = { installed: installedProduct.rocketbrainDesktop?.version,
        entry: 'Home Clone', provider: 'Repository URL', fixture: 'existing-private-enterprise',
        shallowCommits: 1, cloned: true, revisionMatchesFixture: true,
        trackedFiles, trackedJavaFiles, confirmOpen: true, opened: false,
        scope: 'Enterprise remote clone only; project import was declined.' };
      fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify(summary, null, 2));
      console.log('PASS: ' + JSON.stringify(summary));
      return;
    }
    assert.ok(fs.existsSync(path.join(destination, 'pom.xml')));
    await page.screenshot({ path: path.join(evidence, 'cloned-confirm.png') });
    await dialog.getByRole('button', { name: 'Yes', exact: true }).click();
    await dialog.getByText('Trust this project?').waitFor();
    await page.screenshot({ path: path.join(evidence, 'trust.png') });
    await dialog.getByRole('button', { name: 'Trust Project', exact: true }).click();
    const review = await waitFor(() => {
      const native = inspectNative(child.pid);
      return native.found && native;
    }, 30000, 'Clone-open did not reach native Java import review.');
    const continued = inspectNative(child.pid, 'continue');
    assert.equal(continued.clicked, true);
    const opened = await waitFor(() => {
      const state = readMonitor();
      return state?.folders?.some(folder => path.resolve(folder).toLowerCase() === destination.toLowerCase()) && state;
    }, 120000, 'Cloned project folder did not open after Java import review.');
    const summary = { installed: installedProduct.rocketbrainDesktop?.version, entry: 'Home Clone', provider: 'Repository URL',
      cloned: true, confirmOpen: true, trust: true, nativeReviewButtons: review.buttons,
      continued: continued.clicked, opened: true, workspaceTrusted: opened.isTrusted,
      javaStateAtOpen: opened.javaState };
    fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify(summary, null, 2));
    console.log('PASS: ' + JSON.stringify(summary));
  } catch (error) {
    const message = error.stack || String(error);
    fs.writeFileSync(path.join(evidence, 'failure.json'), JSON.stringify(privateMode ? {
      message: message.split('\n')[0].replaceAll(remoteUrl, '[private remote]')
        .replaceAll(privateSource, '[private source]').replaceAll(destination, '[private checkout]'),
      rendererErrorCount: rendererErrors.length, privateFixture: true,
      clonePhase: readMonitor()?.clonePhase, cloneCode: readMonitor()?.cloneCode,
      cloneCategory: readMonitor()?.cloneCategory, cloneExitCode: readMonitor()?.cloneExitCode
    } : { message, monitor: readMonitor(), output, rendererErrors }, null, 2));
    if (!privateMode && page && !page.isClosed())
      await page.screenshot({ path: path.join(evidence, 'failure.png') }).catch(() => {});
    throw error;
  } finally {
    fs.writeFileSync(quit, '');
    await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(15000)]);
    if (child.exitCode === null) child.kill();
    if (browser) await browser.close().catch(() => {});
  }
}
main().catch(error => {
  if (privateMode) console.error('Private Enterprise clone probe failed; inspect redacted failure.json.');
  else console.error(error.stack || error);
  process.exitCode = 1;
});
