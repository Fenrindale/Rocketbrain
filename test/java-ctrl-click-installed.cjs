'use strict';

// Reproduce a Java method Ctrl+click in a separate installed Desktop profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');
const { collectDefinitionPhases } = require('./helpers/java-navigation-log.cjs');
const { readyForCtrlClick } = require('./helpers/java-ctrl-click-monitor.cjs');
const { isolatedDesktopEnvironment } = require('./helpers/isolated-desktop-env.cjs');

const [executable, evidenceParent] = process.argv.slice(2);
const databaseMode = process.env.RB_CTRL_CLICK_MODE === 'datagrip';
const expectBlocked = process.env.RB_CTRL_CLICK_EXPECT_BLOCKED === '1';
const multiCursorModifier = process.env.RB_CTRL_CLICK_MULTI_CURSOR_MODIFIER;
assert.ok(multiCursorModifier === undefined || ['alt', 'ctrlCmd'].includes(multiCursorModifier),
  'RB_CTRL_CLICK_MULTI_CURSOR_MODIFIER must be alt or ctrlCmd.');
const earlyClick = process.env.RB_CTRL_CLICK_EARLY === '1';
const verifyBackAndShortcut = process.env.RB_CTRL_CLICK_VERIFY_BACK === '1';
const gradle84 = process.env.RB_CTRL_CLICK_FIXTURE === 'gradle84';
const coldGradle = gradle84 && process.env.RB_CTRL_CLICK_COLD_GRADLE === '1';
// Diagnostic mode measures the mouse request before making a direct definition
// probe. Ordinary readiness polling itself sends definition requests, so it
// cannot attribute a later request in the Java log to the Ctrl+click.
const diagnostic = process.env.RB_CTRL_CLICK_DIAGNOSTIC === '1';
const gradleDelayMs = Number(process.env.RB_CTRL_CLICK_GRADLE_DELAY_MS || 0);
assert.ok(Number.isInteger(gradleDelayMs) && gradleDelayMs >= 0 && gradleDelayMs <= 60000,
  'Gradle import delay must be between 0 and 60000 milliseconds.');
const sourceFile = gradle84 ? 'app/src/main/java/fixture/NavigationProbe.java' :
  'src/main/java/dev/rocketbrain/App.java';
const methodCall = gradle84 ? 'CoreService.answer' : 'greeter.greet';
const definitionFile = gradle84 ? 'CoreService.java' : 'Greeter.java';
assert.ok(executable && evidenceParent,
  'Usage: node test/java-ctrl-click-installed.cjs <installed Rocketbrain.exe> <evidence directory>');
const exe = fs.realpathSync(executable);
const developmentExtension = process.env.RB_CTRL_CLICK_EXTENSION_DEV &&
  fs.realpathSync(process.env.RB_CTRL_CLICK_EXTENSION_DEV);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');
fs.mkdirSync(evidenceParent, { recursive: true });
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(evidenceParent), 'ctrl-click-'));
const profile = path.join(evidence, 'profile');
const definitionTrace = () => collectDefinitionPhases(path.join(profile, 'logs'));
const project = path.join(evidence, 'project');
const driver = path.join(evidence, 'driver');
const monitor = path.join(evidence, 'monitor.json');
const probe = path.join(evidence, 'probe');
const quit = path.join(evidence, 'quit');
for (const folder of [path.join(profile, 'User'), driver]) fs.mkdirSync(folder, { recursive: true });
if (gradle84) {
  const modules = ['app', 'core', ...Array.from({ length: 15 }, (_, index) =>
    'p_' + String(index + 1).padStart(2, '0'))];
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(path.join(project, 'settings.gradle'),
    `rootProject.name='gradle84-navigation'\ninclude ${modules.map(name => `'${name}'`).join(', ')}\n` +
    (gradleDelayMs ? `Thread.sleep(${gradleDelayMs})\n` : ''));
  fs.writeFileSync(path.join(project, 'build.gradle'),
    "subprojects { apply plugin: 'java'; java { sourceCompatibility=JavaVersion.VERSION_17; targetCompatibility=JavaVersion.VERSION_17 } }\n");
  for (const module of modules) fs.mkdirSync(path.join(project, module), { recursive: true });
  fs.writeFileSync(path.join(project, 'app/build.gradle'), "dependencies { implementation project(':core') }\n");
  fs.writeFileSync(path.join(project, 'core/build.gradle'), '');
  const appSource = path.join(project, 'app/src/main/java/fixture');
  const coreSource = path.join(project, 'core/src/main/java/fixture/core');
  for (const folder of [appSource, coreSource]) fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(appSource, 'NavigationProbe.java'),
    'package fixture;\nimport java.util.Map;\nimport fixture.core.CoreService;\npublic class NavigationProbe {\n' +
    '  public int value() { return CoreService.answer(); }\n' +
    '  public Map<String,Integer> jdk() { return Map.of("answer",CoreService.answer()); }\n}\n');
  fs.writeFileSync(path.join(coreSource, 'CoreService.java'),
    'package fixture.core;\npublic final class CoreService { public static int answer() { return 42; } }\n');
  const wrapper = fs.realpathSync(process.env.RB_CTRL_CLICK_WRAPPER_SOURCE);
  for (const file of ['gradlew', 'gradlew.bat']) {
    fs.copyFileSync(path.join(wrapper, file), path.join(project, file));
  }
  fs.cpSync(path.join(wrapper, 'gradle'), path.join(project, 'gradle'), { recursive: true });
} else {
  fs.cpSync(path.join(__dirname, 'fixtures/java/maven'), project, {
    recursive: true, filter: file => path.basename(file) !== 'target'
  });
}
const app = path.join(path.dirname(exe), 'resources', 'app');
const product = JSON.parse(fs.readFileSync(path.join(app, 'product.json'), 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
const appData = process.env.APPDATA || path.join(process.env.USERPROFILE, 'AppData', 'Roaming');
const engineConfig = JSON.parse(fs.readFileSync(path.join(appData, 'Rocketbrain', 'User', 'globalStorage',
  'rocketbrain-local.rocketbrain', 'java-engine', 'rocketbrain-java-settings.json'), 'utf8'));
const javaHome = engineConfig.javaHome || engineConfig.settings?.['rocketbrain.java.javaHome'] ||
  engineConfig['rocketbrain.java.javaHome'];
const serverPath = engineConfig.serverPath || engineConfig.settings?.['rocketbrain.java.serverPath'] ||
  engineConfig['rocketbrain.java.serverPath'];
assert.ok(fs.existsSync(path.join(javaHome, 'bin', 'java.exe')));
assert.ok(fs.existsSync(serverPath));
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
  'rocketbrain.java.enabled': true,
  'rocketbrain.java.javaHome': javaHome,
  'rocketbrain.java.serverPath': serverPath,
  ...(multiCursorModifier && { 'editor.multiCursorModifier': multiCursorModifier }),
  ...(gradle84 && { 'rocketbrain.java.gradleHome': fs.realpathSync(process.env.RB_CTRL_CLICK_GRADLE_HOME) }),
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none'
}, null, 2));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'java-ctrl-click-driver', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs', activationEvents: ['onStartupFinished'],
  extensionDependencies: ['rocketbrain-local.rocketbrain']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), `
const fs = require('node:fs');
const vscode = require('vscode');
exports.activate = async context => {
  const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');
  const api = await extension.activate();
  if (process.env.RB_CTRL_CLICK_MODE === 'datagrip') {
    await vscode.commands.executeCommand('rocketbrain.mode.datagrip');
    await api.java.stop();
  }
  const file = vscode.Uri.file(process.env.RB_CTRL_CLICK_FILE);
  const document = await vscode.workspace.openTextDocument(file);
  await vscode.window.showTextDocument(document);
  let busy = false;
  let lastProbeId, lastProbeResult;
  const timer = setInterval(async () => {
    if (fs.existsSync(process.env.RB_CTRL_CLICK_QUIT)) {
      clearInterval(timer);
      await vscode.commands.executeCommand('workbench.action.quit');
      return;
    }
    if (busy) return;
    busy = true;
    try {
      const setting = vscode.workspace.getConfiguration().inspect('editor.multiCursorModifier');
      const report = {
        extensionPath: extension.extensionPath,
        state: api.java.getState(),
        modifier: vscode.workspace.getConfiguration('editor').get('multiCursorModifier'),
        modifierGlobal: setting?.globalValue,
        modifierWorkspace: setting?.workspaceValue,
        workspaceTrusted: vscode.workspace.isTrusted,
        workspaceFolderCount: vscode.workspace.workspaceFolders?.length ?? 0,
        activeLanguage: vscode.window.activeTextEditor?.document.languageId,
        active: vscode.window.activeTextEditor?.document.uri.toString(),
      };
      const requestedProbe = process.env.RB_CTRL_CLICK_DIAGNOSTIC === '1' &&
        fs.existsSync(process.env.RB_CTRL_CLICK_PROBE)
          ? fs.readFileSync(process.env.RB_CTRL_CLICK_PROBE, 'utf8') : undefined;
      if ((report.active === file.toString() && process.env.RB_CTRL_CLICK_EARLY !== '1' &&
        process.env.RB_CTRL_CLICK_DIAGNOSTIC !== '1') || requestedProbe && requestedProbe !== lastProbeId) {
        const needle = process.env.RB_CTRL_CLICK_NEEDLE;
        const offset = document.getText().indexOf(needle) + needle.lastIndexOf('.') + 2;
        const position = document.positionAt(offset);
        const targets = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', file, position);
        lastProbeResult = { id: requestedProbe, targets: targets.map(item => ({
          uri: (item.targetUri || item.uri).toString(),
          range: item.targetRange || item.range,
        })) };
        lastProbeId = requestedProbe;
      }
      if (lastProbeResult) {
        report.definitionTargets = lastProbeResult.targets;
        if (lastProbeResult.id) report.definitionProbeId = lastProbeResult.id;
      }
      fs.writeFileSync(process.env.RB_CTRL_CLICK_MONITOR + '.tmp', JSON.stringify(report));
      fs.renameSync(process.env.RB_CTRL_CLICK_MONITOR + '.tmp', process.env.RB_CTRL_CLICK_MONITOR);
    } catch (error) {
      fs.writeFileSync(process.env.RB_CTRL_CLICK_MONITOR, JSON.stringify({ error: error.stack || error.message }));
    } finally { busy = false; }
  }, 750);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
};
`);

const env = isolatedDesktopEnvironment(process.env, {
  RB_CTRL_CLICK_FILE: path.join(project, sourceFile),
  RB_CTRL_CLICK_NEEDLE: methodCall,
  RB_CTRL_CLICK_EARLY: earlyClick ? '1' : '0',
  RB_CTRL_CLICK_DIAGNOSTIC: diagnostic ? '1' : '0',
  RB_CTRL_CLICK_PROBE: probe,
  RB_CTRL_CLICK_MODE: databaseMode ? 'datagrip' : 'intellij',
  RB_CTRL_CLICK_MONITOR: monitor, RB_CTRL_CLICK_QUIT: quit,
  GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0'
});
if (coldGradle) {
  const distribution = path.join(process.env.USERPROFILE, '.gradle', 'wrapper', 'dists', 'gradle-8.4-bin');
  const destination = path.join(evidence, 'gradle-home', 'wrapper', 'dists', 'gradle-8.4-bin');
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.cpSync(distribution, destination, { recursive: true });
  env.GRADLE_USER_HOME = path.join(evidence, 'gradle-home');
}
const waitFor = async (probe, milliseconds, message) => {
  const deadline = Date.now() + milliseconds;
  while (Date.now() < deadline) {
    const result = await probe();
    if (result) return result;
    await delay(250);
  }
  throw Error(message);
};
const readMonitor = () => fs.existsSync(monitor) ? JSON.parse(fs.readFileSync(monitor, 'utf8')) : null;

async function invocationPoint(page) {
  const line = page.locator('.editor-instance:visible .view-line').filter({ hasText: methodCall }).first();
  await line.waitFor({ timeout: 20000 });
  return line.evaluate((element, needle) => {
    let offset = element.textContent.indexOf(needle) + needle.lastIndexOf('.') + 2;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (offset < node.textContent.length) {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        const rectangle = range.getBoundingClientRect();
        const lineRectangle = element.getBoundingClientRect();
        // Monaco view zones can shift text-node range geometry while the line stays put.
        return { x: rectangle.x + rectangle.width / 2,
          y: lineRectangle.y + lineRectangle.height / 2 };
      }
      offset -= node.textContent.length;
    }
    throw Error('Method call is not rendered.');
  }, methodCall);
}

async function main() {
  console.log('Evidence: ' + evidence);
  console.log('Installed extension: ' + product.rocketbrainDesktop?.extensionVersion);
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir',
    'agent-plugins-dir', 'extensions-download-dir'].map(name => `--${name}=${path.join(evidence, name)}`);
  const child = spawn(exe, [project, '--new-window', `--user-data-dir=${profile}`, ...isolated,
    ...(developmentExtension ? [`--extensionDevelopmentPath=${developmentExtension}`] : []),
    `--extensionDevelopmentPath=${driver}`, '--disable-workspace-trust', '--disable-updates',
    '--disable-telemetry', '--disable-gpu', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0'], { windowsHide: true, env });
  let endpoint, exit, browser, page, output = '';
  const capture = data => {
    output = (output + data).slice(-16000);
    endpoint ||= output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', capture);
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
    if (diagnostic) {
      // Keep the direct provider probe out of the mouse interval. Otherwise
      // its definition request is indistinguishable from a Ctrl+click request.
      const before = await waitFor(() => {
        const report = readMonitor();
        return report?.active?.endsWith('/' + path.basename(sourceFile)) && report;
      }, 30000, 'The Java source did not become the active editor.');
      const phasesBefore = definitionTrace();
      await page.screenshot({ path: path.join(evidence, 'diagnostic-before.png') });
      const point = await invocationPoint(page);
      await page.keyboard.down('Control');
      let hover, phasesAfterHover;
      try {
        await page.mouse.move(point.x, point.y);
        await delay(900);
        hover = await page.evaluate(({ x, y }) => {
          const hit = document.elementFromPoint(x, y);
          return { cursor: hit && getComputedStyle(hit).cursor,
            linkCount: document.querySelectorAll('.editor-instance .view-line .goto-definition-link').length,
            hoverCount: [...document.querySelectorAll('.monaco-hover, .content-hover')]
              .filter(item => item.getClientRects().length).length };
        }, point);
        await page.screenshot({ path: path.join(evidence, 'diagnostic-hover.png') });
        phasesAfterHover = definitionTrace();
        await page.mouse.click(point.x, point.y);
      } finally { await page.keyboard.up('Control'); }
      await delay(2000);
      const afterClick = readMonitor();
      const phasesAfterClick = definitionTrace();
      await page.screenshot({ path: path.join(evidence, 'diagnostic-after-click.png') });
      const probeId = String(Date.now());
      fs.writeFileSync(probe, probeId);
      const afterProbe = await waitFor(() => {
        const report = readMonitor();
        return report?.definitionProbeId === probeId || report?.error ? report : null;
      }, 190000, 'The direct definition provider probe did not finish.');
      const result = { installedVersion: product.rocketbrainDesktop?.extensionVersion,
        before, point, hover, phasesBefore, phasesAfterHover, afterClick, phasesAfterClick,
        afterProbe, phasesAfterProbe: definitionTrace() };
      fs.writeFileSync(path.join(evidence, 'diagnostic.json'), JSON.stringify(result, null, 2));
      console.log('DIAGNOSTIC CAPTURED: ' + JSON.stringify({
        activeLanguage: before.activeLanguage, modifier: before.modifier,
        hover, activeAfterClick: afterClick?.active,
        hoverIntervalEvents: phasesAfterHover.events.length - phasesBefore.events.length,
        clickIntervalEvents: phasesAfterClick.events.length - phasesAfterHover.events.length,
        directDefinitionTargets: afterProbe?.definitionTargets?.length ?? null }));
      return;
    }
    if (earlyClick) {
      const initial = await waitFor(() => {
        const report = readMonitor();
        return report?.active?.endsWith('/' + path.basename(sourceFile)) && report.state?.indexingPending && report;
      }, 30000, 'The Java editor was not observed while the project import was pending.');
      const point = await invocationPoint(page);
      await page.keyboard.down('Control');
      let hover;
      try {
        await page.mouse.move(point.x, point.y);
        await delay(200);
        hover = await page.evaluate(({ x, y }) => {
          const hit = document.elementFromPoint(x, y);
          return { className: hit?.className, cursor: hit && getComputedStyle(hit).cursor,
            linkCount: document.querySelectorAll('.editor-instance .view-line .goto-definition-link').length };
        }, point);
        await page.screenshot({ path: path.join(evidence, 'early-hover.png') });
        await page.mouse.click(point.x, point.y);
      } finally { await page.keyboard.up('Control'); }
      const clickedAt = Date.now();
      const attempt = { initialState: initial.state, point, hover, clickedAt: new Date(clickedAt).toISOString(), gradleDelayMs };
      fs.writeFileSync(path.join(evidence, 'early-attempt.json'), JSON.stringify(attempt, null, 2));
      await waitFor(() => page.locator('.tabs-container .tab.active').filter({ hasText: definitionFile }).count(),
        180000, 'A single Ctrl+click during import did not navigate after Java became ready.');
      const activeAfterClick = await waitFor(() => {
        const active = readMonitor()?.active;
        return active?.endsWith('/' + definitionFile) && active;
      }, 10000, 'The Java extension did not observe the early click destination.');
      const result = { ...attempt, activeAfterClick, finalState: readMonitor()?.state,
        definitionTrace: definitionTrace(),
        navigationDelayMs: Date.now() - clickedAt };
      fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify(result, null, 2));
      await page.screenshot({ path: path.join(evidence, 'after.png') });
      console.log('PASS EARLY CLICK: ' + JSON.stringify({ hover, activeAfterClick }));
      return;
    }
    if (expectBlocked) {
      const blocked = await waitFor(() => {
        const report = readMonitor();
        return report?.state?.state === 'stopped' && Array.isArray(report.definitionTargets) &&
          report.definitionTargets.length === 0 && report;
      }, 30000, 'Expected the current Database-mode Java navigation failure.');
      fs.writeFileSync(path.join(evidence, 'blocked.json'), JSON.stringify(blocked, null, 2));
      console.log('CONFIRMED BLOCKED: ' + JSON.stringify({ state: blocked.state.state,
        modifier: blocked.modifier, definitions: blocked.definitionTargets }));
      return;
    }
    const before = await waitFor(() => readyForCtrlClick(readMonitor(), sourceFile, definitionFile),
      180000, 'Java definition provider did not resolve ' + methodCall + '.');
    assert.equal(before.modifier, multiCursorModifier || 'alt',
      'The isolated profile must apply the requested multi-cursor modifier.');
    assert.equal(before.modifierGlobal, multiCursorModifier,
      'The isolated profile must expose the requested global gesture setting.');
    if (developmentExtension) assert.equal(fs.realpathSync(before.extensionPath), developmentExtension,
      'The installed test must activate the rebuilt development extension.');
    if (gradle84) {
      const release = fs.readFileSync(path.join(before.state.gradleJavaHome, 'release'), 'utf8');
      assert.match(release, /^JAVA_VERSION="?20\./m, 'Gradle 8.4 must use the automatically selected Java 20.');
    }
    console.log('Before mouse: ' + JSON.stringify(before));
    await page.screenshot({ path: path.join(evidence, 'before.png') });
    const point = await invocationPoint(page);
    await page.keyboard.down('Control');
    let hover;
    try {
      await page.mouse.move(point.x, point.y);
      await delay(900);
      hover = await page.evaluate(() => ({
        linkCount: document.querySelectorAll('.editor-instance .view-line .goto-definition-link').length,
        contentHover: [...document.querySelectorAll('.monaco-hover, .content-hover')]
          .filter(item => item.getClientRects().length)
          .map(item => item.textContent.slice(0, 400)),
      }));
      assert.ok(hover.linkCount > 0, 'Ctrl+hover must expose a definition link before the click.');
      await page.screenshot({ path: path.join(evidence, 'hover.png') });
      await page.mouse.click(point.x, point.y);
    } finally { await page.keyboard.up('Control'); }
    await page.locator('.tabs-container .tab.active').filter({ hasText: definitionFile })
      .waitFor({ state: 'visible', timeout: 15000 });
    const activeAfterClick = await waitFor(() => {
      const active = readMonitor()?.active;
      return active?.endsWith('/' + definitionFile) && active;
    }, 10000, 'The Java extension did not observe the definition editor becoming active.');
    const result = { installedVersion: product.rocketbrainDesktop?.extensionVersion,
      modifier: before.modifier, directDefinition: before.definitionTargets, hover,
      activeAfterClick, definitionTrace: definitionTrace() };
    if (verifyBackAndShortcut) {
      await page.keyboard.press('Control+Alt+ArrowLeft');
      result.activeAfterBack = await waitFor(() => {
        const active = readMonitor()?.active;
        return active?.endsWith('/' + path.basename(sourceFile)) && active;
      }, 15000, 'Ctrl+Alt+Left did not return to the method call.');
      const returnPoint = await invocationPoint(page);
      await page.mouse.click(returnPoint.x, returnPoint.y);
      await page.keyboard.press('Control+b');
      result.activeAfterCtrlB = await waitFor(() => {
        const active = readMonitor()?.active;
        return active?.endsWith('/' + definitionFile) && active;
      }, 15000, 'Ctrl+B did not navigate to the method declaration.');
    }
    fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify(result, null, 2));
    await page.screenshot({ path: path.join(evidence, 'after.png') });
    console.log('PASS: ' + JSON.stringify(result));
  } catch (error) {
    fs.writeFileSync(path.join(evidence, 'failure.json'), JSON.stringify({ error: error.stack || error.message,
      monitor: readMonitor(), definitionTrace: definitionTrace(), processOutput: output }, null, 2));
    if (page) await page.screenshot({ path: path.join(evidence, 'failure.png'), timeout: 5000 }).catch(() => {});
    throw error;
  } finally {
    fs.writeFileSync(quit, 'quit');
    await waitFor(() => exit, 20000, 'Test Desktop did not quit cleanly.').catch(() => child.kill());
    await browser?.close().catch(() => {});
  }
}

main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
