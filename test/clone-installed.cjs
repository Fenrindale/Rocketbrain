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
const privateImport = privateMode && process.env.RB_CLONE_PRIVATE_IMPORT === '1';
const newWindowMode = !privateMode && process.env.RB_CLONE_NEW_WINDOW === '1';
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(evidenceParent),
  privateMode ? 'clone-private-' : 'clone-local-'));
const source = path.join(evidence, 'source');
const javaInvocationRelative = path.join('src', 'main', 'java', 'dev', 'rocketbrain', 'App.java');
const initialWorkspace = path.join(evidence, 'initial-workspace');
const remote = path.join(evidence, 'remote.git');
const destination = path.join(evidence, 'cloned');
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const monitor = path.join(evidence, 'monitor.json');
const targetMonitor = path.join(evidence, 'monitor-target.json');
const quit = path.join(evidence, 'quit');
const openDialogSignal = path.join(evidence, 'open-clone-dialog');
const revealJavaViewSignal = path.join(evidence, 'reveal-java-projects');
const openJavaSourceSignal = path.join(evidence, 'open-java-source');
const directBackSignal = path.join(evidence, 'direct-navigate-back');
const probe = path.join(evidence, 'native-dialog.ps1');
for (const folder of [path.join(profile, 'User'), driver]) fs.mkdirSync(folder, { recursive: true });
if (newWindowMode) fs.mkdirSync(initialWorkspace);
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
const profileSettings = {
  'security.workspace.trust.enabled': true,
  'telemetry.telemetryLevel': 'off', 'update.mode': 'none'
};
if (process.env.RB_CLONE_JAVA_HOME || process.env.RB_CLONE_JDTLS) {
  assert.ok(process.env.RB_CLONE_JAVA_HOME && process.env.RB_CLONE_JDTLS,
    'Both existing independent Java engine paths are required.');
  profileSettings['rocketbrain.java.javaHome'] = fs.realpathSync(process.env.RB_CLONE_JAVA_HOME);
  profileSettings['rocketbrain.java.serverPath'] = fs.realpathSync(process.env.RB_CLONE_JDTLS);
}
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify(profileSettings, null, 2));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'clone-installed-driver', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs', activationEvents: ['onStartupFinished']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), [
  "const fs = require('node:fs');",
  "const path = require('node:path');",
  "const vscode = require('vscode');",
  "exports.activate = context => {",
  "  let javaViewRevealAttempted = false;",
  "  let javaSourceOpenAttempted = false, javaSourceOpened = false;",
  "  let directBackAttempted = false;",
  "  if (process.env.RB_CLONE_INITIAL_WORKSPACE && (vscode.workspace.workspaceFolders || []).some(folder =>",
  "    folder.uri.fsPath.toLowerCase() === process.env.RB_CLONE_INITIAL_WORKSPACE.toLowerCase())) {",
  "    const openTimer = setInterval(() => {",
  "      if (!fs.existsSync(process.env.RB_CLONE_OPEN_DIALOG_SIGNAL)) return;",
  "      clearInterval(openTimer);",
  "      void vscode.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');",
  "    }, 250);",
  "    context.subscriptions.push({ dispose: () => clearInterval(openTimer) });",
  "  }",
  "  const timer = setInterval(async () => {",
  "    if (fs.existsSync(process.env.RB_CLONE_QUIT)) {",
  "      clearInterval(timer);",
  "      await vscode.commands.executeCommand('workbench.action.quit');",
  "      return;",
  "    }",
  "    try {",
  "      if (!javaViewRevealAttempted && process.env.RB_CLONE_REVEAL_JAVA_VIEW &&",
  "        fs.existsSync(process.env.RB_CLONE_REVEAL_JAVA_VIEW) &&",
  "        (vscode.workspace.workspaceFolders || []).some(folder =>",
  "          folder.uri.fsPath.toLowerCase() !== process.env.RB_CLONE_INITIAL_WORKSPACE?.toLowerCase())) {",
  "        javaViewRevealAttempted = true;",
  "        await vscode.commands.executeCommand('rocketbrain.javaProjects.focus');",
  "      }",
  "      if (!javaSourceOpenAttempted && process.env.RB_CLONE_OPEN_JAVA_SOURCE_SIGNAL &&",
  "        fs.existsSync(process.env.RB_CLONE_OPEN_JAVA_SOURCE_SIGNAL) &&",
  "        (vscode.workspace.workspaceFolders || []).some(folder =>",
  "          folder.uri.fsPath.toLowerCase() === process.env.RB_CLONE_DESTINATION?.toLowerCase())) {",
  "        javaSourceOpenAttempted = true;",
  "        await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(path.join(process.env.RB_CLONE_DESTINATION,",
  "          'src', 'main', 'java', 'dev', 'rocketbrain', 'App.java')));",
  "        javaSourceOpened = true;",
  "      }",
  "      if (!directBackAttempted && process.env.RB_CLONE_DIRECT_BACK_SIGNAL &&",
  "        fs.existsSync(process.env.RB_CLONE_DIRECT_BACK_SIGNAL) &&",
  "        (vscode.workspace.workspaceFolders || []).some(folder =>",
  "          folder.uri.fsPath.toLowerCase() === process.env.RB_CLONE_DESTINATION?.toLowerCase())) {",
  "        directBackAttempted = true;",
  "        await vscode.commands.executeCommand('workbench.action.navigateBack');",
  "      }",
  "      const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');",
  "      const clone = extension?.isActive ? await vscode.commands.executeCommand('rocketbrain.cloneStatus') : null;",
  "      const javaWorkbench = extension?.isActive ? extension.exports?.java?.workbench : null;",
  "      const javaProjects = javaWorkbench?.getSnapshot?.().projects || [];",
  "      const importNode = javaWorkbench?.getTreeChildren?.().find(item => item.kind === 'importStatus');",
  "      const editor = vscode.window.activeTextEditor;",
  "      const tag = value => typeof value === 'string' && /^[a-z][a-z0-9-]{0,50}$/.test(value) ? value : null;",
  "      const report = { at: Date.now(), folders: (vscode.workspace.workspaceFolders || []).map(x => x.uri.fsPath),",
  "        isTrusted: vscode.workspace.isTrusted, extensionActive: !!extension?.isActive,",
  "        javaState: extension?.isActive ? extension.exports.java.getState().state : null,",
  "        javaReady: extension?.isActive ? extension.exports.java.getState().ready === true : false,",
  "        javaSourceOpened,",
  "        directBackAttempted,",
  "        activeJavaFile: editor?.document?.uri?.scheme === 'file' ? path.basename(editor.document.uri.fsPath) : null,",
  "        activeJavaLine: Number.isInteger(editor?.selection?.active?.line) ? editor.selection.active.line + 1 : null,",
  "        javaProjectCount: javaProjects.length,",
  "        javaSourceRootCount: javaProjects.reduce((sum, item) => sum + (item.sourceRoots?.length || 0), 0),",
  "        javaImportState: tag(importNode?.state), javaImportModel: tag(importNode?.model),",
  "        clonePhase: tag(clone?.phase), cloneCode: tag(clone?.code),",
  "        cloneCategory: tag(clone?.diagnostic?.category),",
  "        cloneExitCode: Number.isInteger(clone?.diagnostic?.exitCode) ? clone.diagnostic.exitCode : null };",
  "      const temporary = process.env.RB_CLONE_MONITOR + '.' + process.pid + '.tmp';",
  "      fs.writeFileSync(temporary, JSON.stringify(report));",
  "      fs.renameSync(temporary, process.env.RB_CLONE_MONITOR);",
  "      if (process.env.RB_CLONE_TARGET_MONITOR && report.folders.some(folder =>",
  "        folder.toLowerCase() === process.env.RB_CLONE_DESTINATION?.toLowerCase())) {",
  "        const targetTemporary = process.env.RB_CLONE_TARGET_MONITOR + '.' + process.pid + '.tmp';",
  "        fs.writeFileSync(targetTemporary, JSON.stringify(report));",
  "        fs.renameSync(targetTemporary, process.env.RB_CLONE_TARGET_MONITOR);",
  "      }",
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
if (newWindowMode || privateImport) Object.assign(env, {
  ...(newWindowMode && { RB_CLONE_INITIAL_WORKSPACE: initialWorkspace,
    RB_CLONE_OPEN_DIALOG_SIGNAL: openDialogSignal }),
  RB_CLONE_REVEAL_JAVA_VIEW: revealJavaViewSignal,
  RB_CLONE_OPEN_JAVA_SOURCE_SIGNAL: openJavaSourceSignal, RB_CLONE_DESTINATION: destination,
  RB_CLONE_TARGET_MONITOR: targetMonitor, RB_CLONE_DIRECT_BACK_SIGNAL: directBackSignal });
if (privateMode) env.GCM_INTERACTIVE = 'never';
else Object.assign(env, { GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1' });
const readMonitor = () => {
  if (!fs.existsSync(monitor)) return null;
  try { return JSON.parse(fs.readFileSync(monitor, 'utf8')); }
  catch { return null; }
};
const readTargetMonitor = () => {
  if (!fs.existsSync(targetMonitor)) return null;
  try { return JSON.parse(fs.readFileSync(targetMonitor, 'utf8')); }
  catch { return null; }
};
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
  let stage = 'startup';
  console.log('Evidence: ' + evidence);
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir',
    'agents-extensions-dir', 'agent-plugins-dir', 'extensions-download-dir']
    .map(name => '--' + name + '=' + path.join(evidence, name));
  const child = spawn(exe, ['--new-window', '--user-data-dir=' + profile, ...isolated,
    '--extensionDevelopmentPath=' + driver, '--disable-updates', '--disable-telemetry',
    '--disable-gpu', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    ...(newWindowMode ? [initialWorkspace] : [])],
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
        if (await candidate.locator(newWindowMode ? '.monaco-workbench' : '.rb-home-project-actions:visible').count()) return candidate;
      }
    }, 90000, newWindowMode ? 'Desktop workbench did not appear.' : 'Desktop Home did not appear.');
    page.on('pageerror', error => rendererErrors.push(String(error)));
    const importSettings = page.getByRole('dialog', { name: 'Import Settings' });
    if (await importSettings.count()) {
      await importSettings.getByRole('button', { name: 'Skip Import' }).click();
      await importSettings.waitFor({ state: 'hidden' });
    }
    await waitFor(() => readMonitor()?.at, 30000, 'Extension driver did not activate.');
    if (!newWindowMode) await page.locator('.rb-home-project-actions').getByRole('button', { name: 'Clone' }).click();
    else fs.writeFileSync(openDialogSignal, '');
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
    stage = 'cloning';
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
      if (!privateImport) {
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
    }
    if (!privateMode) {
      assert.ok(fs.existsSync(path.join(destination, 'pom.xml')));
      await page.screenshot({ path: path.join(evidence, 'cloned-confirm.png') });
    }
    stage = 'project-open';
    await dialog.getByRole('button', { name: 'Yes', exact: true }).click();
    await dialog.getByText('Trust this project?').waitFor();
    if (!privateMode) await page.screenshot({ path: path.join(evidence, 'trust.png') });
    await dialog.getByRole('button', { name: 'Trust Project', exact: true }).click();
    if (newWindowMode) {
      await dialog.getByText('Where would you like to open the cloned project?').waitFor();
      await dialog.getByRole('button', { name: 'New Window', exact: true }).click();
    }
    if (privateImport) {
      const picker = page.locator('.quick-input-widget:visible');
      await delay(1000);
      if (await picker.isVisible().catch(() => false))
        await picker.getByText('Gradle', { exact: false }).first().click();
    }
    stage = 'native-java-review';
    const review = await waitFor(() => {
      const native = inspectNative(child.pid);
      return native.found && native;
    }, 30000, 'Clone-open did not reach native Java import review.');
    const continued = inspectNative(child.pid, 'continue');
    assert.equal(continued.clicked, true);
    stage = 'workspace-open';
    const opened = await waitFor(() => {
      const state = readMonitor();
      return state?.folders?.some(folder => path.resolve(folder).toLowerCase() === destination.toLowerCase()) && state;
    }, 120000, 'Cloned project folder did not open after Java import review.');
    const continuation = await waitFor(() => {
      const state = readMonitor();
      if (!state?.folders?.some(folder => path.resolve(folder).toLowerCase() === destination.toLowerCase())) return null;
      if (profileSettings['rocketbrain.java.javaHome'])
        return state.javaProjectCount > 0 && !state.javaImportState ||
          privateImport && state.javaImportState === 'review-required' ? state : null;
      return state.javaProjectCount > 0 || ['trust-needed', 'setup-needed', 'retry-required', 'not-discovered'].includes(state.javaImportState)
        ? state : null;
    }, profileSettings['rocketbrain.java.javaHome'] ? 240000 : 180000,
    profileSettings['rocketbrain.java.javaHome']
      ? 'Configured Java engine did not complete the reviewed project import.'
      : 'Opened folder did not expose a Java project or an actionable import status.');
    stage = 'java-project-observed';
    let javaStatusClicked = false, setupOpened = false, ctrlClickDefinition = false, navigationBack = false;
    let statusCheckClicked = false, statusCheckOutcome = null;
    if (newWindowMode && continuation.javaImportState === 'setup-needed') {
      fs.writeFileSync(revealJavaViewSignal, '');
      const javaPage = await waitFor(async () => {
        for (const context of browser.contexts()) for (const candidate of context.pages()) {
          if (await candidate.getByText('Java setup needed', { exact: true }).first().isVisible().catch(() => false))
            return candidate;
        }
        return null;
      }, 30000, 'The Java Projects setup status was not visible in the opened window.');
      const newWindowImportSettings = javaPage.getByRole('dialog', { name: 'Import Settings' });
      if (await newWindowImportSettings.isVisible().catch(() => false)) {
        await newWindowImportSettings.getByRole('button', { name: 'Skip Import' }).click();
        await newWindowImportSettings.waitFor({ state: 'hidden' });
      }
      await javaPage.getByText('Java setup needed', { exact: true }).first().click();
      javaStatusClicked = true;
      const setupAction = javaPage.getByText('Open Java Setup', { exact: true }).first();
      await setupAction.waitFor({ state: 'visible', timeout: 10000 });
      await javaPage.screenshot({ path: path.join(evidence, 'java-import-setup.png') });
      await setupAction.click();
      await javaPage.getByRole('tab', { name: /Java Setup/ }).first().waitFor({ state: 'visible', timeout: 15000 });
      setupOpened = true;
    }
    if (privateImport && continuation.javaImportState === 'review-required') {
      fs.writeFileSync(revealJavaViewSignal, '');
      const javaPage = await waitFor(async () => {
        for (const context of browser.contexts()) for (const candidate of context.pages()) {
          if (await candidate.getByText('Java import outcome uncertain', { exact: true }).first()
            .isVisible().catch(() => false)) return candidate;
        }
        return null;
      }, 30000, 'The uncertain Java import status was not visible in Java Projects.');
      const resumedImportSettings = javaPage.getByRole('dialog', { name: 'Import Settings' });
      if (await resumedImportSettings.isVisible().catch(() => false)) {
        await resumedImportSettings.getByRole('button', { name: 'Skip Import' }).click();
        await resumedImportSettings.waitFor({ state: 'hidden' });
      }
      await javaPage.getByText('Java import outcome uncertain', { exact: true }).first().click();
      const checkAction = javaPage.getByText('Check Java Project Status', { exact: true }).first();
      await checkAction.waitFor({ state: 'visible', timeout: 10000 });
      await checkAction.click();
      statusCheckOutcome = await waitFor(async () => {
        if (await javaPage.getByText(/JDT has not reported the reviewed Java project yet/).first()
          .isVisible().catch(() => false)) return 'still-unconfirmed';
        if (await javaPage.getByText(/JDT now reports \d+ Java project components/).first()
          .isVisible().catch(() => false)) return 'model-observed-after-check';
        return null;
      }, 45000, 'The Java project status check did not show its read-only result.');
      statusCheckClicked = true;
      await javaPage.screenshot({ path: path.join(evidence, 'java-import-outcome-uncertain.png') });
    }
    const finalContinuation = statusCheckClicked ? readTargetMonitor() || continuation : continuation;
    if (newWindowMode && continuation.javaProjectCount > 0) {
      const invocationLine = fs.readFileSync(path.join(destination, javaInvocationRelative), 'utf8')
        .split(/\r?\n/).findIndex(line => line.includes('greeter.greet')) + 1;
      assert.ok(invocationLine > 0, 'The disposable Java fixture has a method call to follow.');
      await waitFor(() => {
        const state = readMonitor();
        return state?.folders?.some(folder => path.resolve(folder).toLowerCase() === destination.toLowerCase()) &&
          state.javaReady ? state : null;
      }, 90000, 'The imported Java project did not reach definition-ready indexing.');
      fs.writeFileSync(openJavaSourceSignal, '');
      const javaPage = await waitFor(async () => {
        for (const context of browser.contexts()) for (const candidate of context.pages()) {
          if (await candidate.getByRole('tab', { name: /App\.java/ }).first().isVisible().catch(() => false))
            return candidate;
        }
        return null;
      }, 30000, 'The installed editor did not open the cloned Java source.');
      const newWindowImportSettings = javaPage.getByRole('dialog', { name: 'Import Settings' });
      if (await newWindowImportSettings.isVisible().catch(() => false)) {
        await newWindowImportSettings.getByRole('button', { name: 'Skip Import' }).click();
        await newWindowImportSettings.waitFor({ state: 'hidden' });
      }
      const call = javaPage.locator('.monaco-editor .view-line').filter({ hasText: 'greeter.greet' })
        .getByText('greet', { exact: true }).first();
      await call.waitFor({ state: 'visible', timeout: 15000 });
      await javaPage.screenshot({ path: path.join(evidence, 'before-ctrl-click.png') });
      await call.click({ modifiers: ['Control'] });
      await javaPage.getByRole('tab', { name: /Greeter\.java/ }).first().waitFor({ state: 'visible', timeout: 20000 });
      await waitFor(() => {
        const state = readMonitor();
        return state?.folders?.some(folder => path.resolve(folder).toLowerCase() === destination.toLowerCase()) &&
          state.activeJavaFile === 'Greeter.java' && state.activeJavaLine === 4 ? state : null;
      }, 20000, 'Ctrl+click did not place the cursor on the greet declaration.');
      ctrlClickDefinition = true;
      await javaPage.screenshot({ path: path.join(evidence, 'after-ctrl-click.png') });
      await javaPage.keyboard.press('Control+Alt+ArrowLeft');
      await javaPage.screenshot({ path: path.join(evidence, 'after-navigation-back-attempt.png') });
      fs.writeFileSync(path.join(evidence, 'navigation-focus.json'), JSON.stringify(await javaPage.evaluate(() => ({
        activeTag: document.activeElement?.tagName || null,
        activeClass: typeof document.activeElement?.className === 'string' ? document.activeElement.className : null,
        focusedEditor: Boolean(document.querySelector('.monaco-editor.focused'))
      })), null, 2));
      const keyBack = await waitFor(() => {
        const state = readTargetMonitor();
        return state?.activeJavaFile === 'App.java' && state.activeJavaLine === invocationLine ? state : null;
      }, 6000, 'Keyboard Back did not restore the call.').catch(() => null);
      if (!keyBack) {
        const afterKey = readTargetMonitor();
        fs.writeFileSync(directBackSignal, '');
        const directBack = await waitFor(() => {
          const state = readTargetMonitor();
          return state?.directBackAttempted && state;
        }, 10000, 'Direct Navigate Back command was not dispatched.');
        fs.writeFileSync(path.join(evidence, 'navigation-back-diagnostic.json'), JSON.stringify({
          afterKey, afterDirect: directBack
        }, null, 2));
        await javaPage.screenshot({ path: path.join(evidence, 'after-direct-back-attempt.png') });
        throw Error('Ctrl+Alt+Left did not return to the original Java method call.');
      }
      navigationBack = true;
      await javaPage.screenshot({ path: path.join(evidence, 'after-navigation-back.png') });
    }
    const summary = { installed: installedProduct.rocketbrainDesktop?.version,
      entry: newWindowMode ? 'Clone dialog in existing workspace' : 'Home Clone',
      newWindow: newWindowMode, configuredEngine: Boolean(profileSettings['rocketbrain.java.javaHome']),
      provider: 'Repository URL', ...(privateImport && { fixture: 'existing-private-enterprise',
        revisionMatchesFixture: true, trackedFiles: gitRead(destination, 'ls-files').split(/\r?\n/).filter(Boolean).length,
        trackedJavaFiles: gitRead(destination, 'ls-files', '--', '*.java').split(/\r?\n/).filter(Boolean).length }),
      cloned: true, confirmOpen: true, trust: true, nativeReviewButtons: review.buttons,
      continued: continued.clicked, opened: true, workspaceTrusted: opened.isTrusted,
      javaStateAtOpen: opened.javaState, javaImportState: finalContinuation.javaImportState,
      javaImportModel: finalContinuation.javaImportModel,
      javaProjectCount: finalContinuation.javaProjectCount, javaSourceRootCount: finalContinuation.javaSourceRootCount,
      javaStatusClicked, setupOpened, statusCheckClicked, statusCheckOutcome, ctrlClickDefinition, navigationBack,
      outcome: finalContinuation.javaProjectCount > 0 ? 'java-model-observed' :
        finalContinuation.javaImportState === 'review-required' ? 'java-import-unconfirmed' : 'import-needs-action' };
    fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify(summary, null, 2));
    console.log((summary.outcome === 'java-import-unconfirmed' ? 'PARTIAL: ' : 'PASS: ') + JSON.stringify(summary));
    if (summary.outcome === 'java-import-unconfirmed') process.exitCode = 1;
  } catch (error) {
    const message = error.stack || String(error);
    fs.writeFileSync(path.join(evidence, 'failure.json'), JSON.stringify(privateMode ? {
      message: message.split('\n')[0].replaceAll(remoteUrl, '[private remote]')
        .replaceAll(privateSource, '[private source]').replaceAll(destination, '[private checkout]'),
      stage, rendererErrorCount: rendererErrors.length, privateFixture: true,
      clonePhase: readMonitor()?.clonePhase, cloneCode: readMonitor()?.cloneCode,
      cloneCategory: readMonitor()?.cloneCategory, cloneExitCode: readMonitor()?.cloneExitCode,
      javaState: readTargetMonitor()?.javaState || readMonitor()?.javaState,
      javaImportState: readTargetMonitor()?.javaImportState || readMonitor()?.javaImportState,
      javaProjectCount: readTargetMonitor()?.javaProjectCount ?? readMonitor()?.javaProjectCount,
      javaSourceRootCount: readTargetMonitor()?.javaSourceRootCount ?? readMonitor()?.javaSourceRootCount
    } : { message, monitor: readMonitor(), targetMonitor: readTargetMonitor(), output, rendererErrors }, null, 2));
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
