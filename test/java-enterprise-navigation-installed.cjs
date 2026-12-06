'use strict';

// Opt-in installed Desktop check against an existing, disposable private clone.
// The pointer, checkout, screenshots, source paths and raw results stay in ignored captures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { execFileSync, spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { lexJava } = require('../src/spring/java');
const { browserRuntime } = require('./helpers/browser-runtime');

const [executable, evidenceParent] = process.argv.slice(2);
const checkLongHoverClick = process.env.RB_NAV_LONG_HOVER_CLICK === '1';
const pointer = process.env.ROCKETBRAIN_PRIVATE_JAVA_FIXTURE_POINTER;
assert.ok(executable && evidenceParent && pointer,
  'Usage: set ROCKETBRAIN_PRIVATE_JAVA_FIXTURE_POINTER to a private pointer, then pass installed exe and ignored evidence directory.');
const checkoutRoot = execFileSync('git', ['rev-parse', '--show-toplevel'],
  { cwd: __dirname, encoding: 'utf8', windowsHide: true }).trim();
const captures = fs.realpathSync(path.join(checkoutRoot, 'research', 'captures'));
execFileSync('git', ['-C', checkoutRoot, 'check-ignore', '-q', 'research/captures'],
  { windowsHide: true });
const inside = (parent, child) => {
  const relative = path.relative(parent, child);
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};
let privateRoot, selectorFile;
try {
  const rawPointer = fs.readFileSync(fs.realpathSync(pointer), 'utf8').trim();
  const record = rawPointer.startsWith('{') ? JSON.parse(rawPointer) : { disposableClone: rawPointer };
  const target = record.disposableClone;
  assert.equal(typeof target, 'string');
  privateRoot = fs.realpathSync(target);
  if (record.selectorFile) selectorFile = fs.realpathSync(record.selectorFile);
} catch {
  throw Error('The private disposable Java fixture pointer is unavailable.');
}
const evidenceAbsolute = path.resolve(evidenceParent);
assert.ok(inside(captures, privateRoot) && inside(captures, evidenceAbsolute),
  'The disposable clone and evidence directory must both be under ignored research/captures.');
fs.mkdirSync(evidenceAbsolute, { recursive: true });
const evidenceBase = fs.realpathSync(evidenceAbsolute);
assert.ok(inside(captures, evidenceBase));
assert.ok(fs.statSync(privateRoot).isDirectory() && fs.existsSync(path.join(privateRoot, '.git')));
const exe = fs.realpathSync(executable);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const product = JSON.parse(fs.readFileSync(path.join(path.dirname(exe), 'resources', 'app', 'product.json'), 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
const git = (...args) => execFileSync('git', ['-C', privateRoot, ...args],
  { encoding: 'utf8', windowsHide: true, timeout: 30000 });
const tracked = git('ls-files', '-z').split('\0').filter(Boolean);
const javaPaths = tracked.filter(name => name.endsWith('.java') && name.includes('/src/main/java/') &&
  !name.includes('/build/') && !name.includes('/target/'));
const beforeStatus = git('status', '--porcelain=v1');
assert.equal(beforeStatus, '', 'The disposable private clone must start clean.');
assert.ok(tracked.length >= 4000 && javaPaths.length >= 600,
  'The pointer does not identify the authorized large Java test clone.');
let knownCall;
if (selectorFile) {
  try {
    const selected = JSON.parse(fs.readFileSync(selectorFile, 'utf8')).selected;
    assert.ok(selected && typeof selected.symbol === 'string' && /^[A-Za-z_$][\w$]{3,80}$/.test(selected.symbol));
    const caller = String(selected.caller).replaceAll('\\', '/');
    const target = String(selected.target).replaceAll('\\', '/');
    assert.ok(javaPaths.includes(caller) && javaPaths.includes(target));
    const callFile = fs.realpathSync(path.join(privateRoot, caller));
    const targetFile = fs.realpathSync(path.join(privateRoot, target));
    assert.ok(inside(privateRoot, callFile) && inside(privateRoot, targetFile));
    for (const [file, line, column] of [
      [callFile, selected.callLine, selected.callColumn],
      [targetFile, selected.declarationLine, selected.declarationColumn]
    ]) {
      assert.ok(Number.isSafeInteger(line) && line > 0 && Number.isSafeInteger(column) && column > 0);
      const text = fs.readFileSync(file, 'utf8').split(/\r?\n/)[line - 1];
      assert.equal(text?.slice(column - 1, column - 1 + selected.symbol.length), selected.symbol);
    }
    knownCall = { file: callFile, relative: caller, line: selected.callLine - 1,
      character: selected.callColumn, symbol: selected.symbol, qualified: true,
      knownTarget: { file: targetFile, line: selected.declarationLine - 1 } };
  } catch {
    throw Error('The private Java navigation selector is unavailable or invalid.');
  }
}
const { chromium } = browserRuntime();
assert.ok(chromium);
const evidence = fs.mkdtempSync(path.join(evidenceBase, 'java-enterprise-nav-'));
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const candidatesFile = path.join(evidence, 'candidates.json');
const choicesFile = path.join(evidence, 'choices.json');
const commandFile = path.join(evidence, 'command.json');
const monitorBase = path.join(evidence, 'monitor.json');
const quit = path.join(evidence, 'quit');
for (const folder of [path.join(profile, 'User'), driver]) fs.mkdirSync(folder, { recursive: true });

function candidatesFor(file, relative) {
  const content = fs.readFileSync(file, 'utf8');
  if (content.length > 240000 || content.includes('\0')) return [];
  const lines = content.split(/\r?\n/);
  const starts = [0];
  for (let index = 0; index < content.length; index++) if (content[index] === '\n') starts.push(index + 1);
  const position = offset => {
    let low = 0, high = starts.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (starts[mid] <= offset) low = mid; else high = mid - 1;
    }
    return { line: low, character: offset - starts[low] };
  };
  const { tokens, issues } = lexJava(content);
  if (issues.length) return [];
  const banned = new Set(['if','for','while','switch','catch','new','return','throw','super','this',
    'synchronized','try','get','set','equals','hashCode','toString','size','add','put','println']);
  const found = [];
  for (let index = 1; index < tokens.length - 1 && found.length < 8; index++) {
    const current = tokens[index], previous = tokens[index - 1];
    if (current.kind !== 'id' || tokens[index + 1].text !== '(' || banned.has(current.text) ||
        current.text.length < 4 || previous.text === '@') continue;
    const point = position(current.start);
    const lineText = lines[point.line];
    if (!lineText || lineText.includes('\t') || lineText.length > 220 ||
        lineText.split(current.text).length !== 2) continue;
    // Qualified calls are more likely to be usages; a real definition provider decides.
    if (previous.text !== '.' && found.length >= 2) continue;
    found.push({ file, relative, line: point.line, character: point.character + 1,
      symbol: current.text, qualified: previous.text === '.' });
  }
  return found;
}

const grouped = new Map();
for (const relative of javaPaths) {
  const moduleName = relative.split('/src/main/java/')[0];
  if (!grouped.has(moduleName)) grouped.set(moduleName, []);
  grouped.get(moduleName).push(relative);
}
const candidates = knownCall ? [knownCall] : [];
for (const files of [...grouped.values()].sort((left, right) => right.length - left.length)) {
  let fromModule = 0;
  for (const relative of files.slice(0, 6)) {
    const selected = candidatesFor(path.join(privateRoot, relative), relative).slice(0, 12 - fromModule);
    candidates.push(...selected);
    fromModule += selected.length;
    if (fromModule >= 12) break;
  }
  if (candidates.length >= 180) break;
}
assert.ok(candidates.length >= 20, 'No representative Java method call candidates were found.');
fs.writeFileSync(candidatesFile, JSON.stringify(candidates));
if (process.env.RB_NAV_PREFLIGHT_ONLY === '1') {
  const sampledModules = new Set(candidates.map(item => item.relative.split('/src/main/java/')[0])).size;
  fs.writeFileSync(path.join(evidence, 'preflight.json'), JSON.stringify({
    trackedFiles: tracked.length, trackedJava: javaPaths.length,
    moduleGroups: grouped.size, sampledModules, lexicalCandidates: candidates.length,
    knownCallCandidate: Boolean(knownCall)
  }, null, 2));
  console.log('Private Java navigation preflight: ' + JSON.stringify({
    trackedFiles: tracked.length, trackedJava: javaPaths.length,
    moduleGroups: grouped.size, sampledModules, lexicalCandidates: candidates.length,
    knownCallCandidate: Boolean(knownCall)
  }));
  process.exit(0);
}

const appData = process.env.APPDATA || path.join(process.env.USERPROFILE, 'AppData', 'Roaming');
const engineFile = path.join(appData, 'Rocketbrain', 'User', 'globalStorage',
  'rocketbrain-local.rocketbrain', 'java-engine', 'rocketbrain-java-settings.json');
const engine = JSON.parse(fs.readFileSync(engineFile, 'utf8'));
const javaHome = engine.javaHome || engine['rocketbrain.java.javaHome'] ||
  engine.settings?.['rocketbrain.java.javaHome'];
const serverPath = engine.serverPath || engine['rocketbrain.java.serverPath'] ||
  engine.settings?.['rocketbrain.java.serverPath'];
assert.ok(fs.existsSync(path.join(javaHome, 'bin', 'java.exe')) && fs.existsSync(serverPath));
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
  'rocketbrain.java.enabled': true,
  'rocketbrain.java.javaHome': javaHome,
  'rocketbrain.java.serverPath': serverPath,
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none'
}, null, 2));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'enterprise-java-navigation-driver', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs', activationEvents: ['onStartupFinished'],
  extensionDependencies: ['rocketbrain-local.rocketbrain']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), `
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
exports.activate = async context => {
  const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');
  const api = await extension.activate();
  await vscode.commands.executeCommand('rocketbrain.mode.intellij');
  await api.java.start();
  const root = process.env.RB_NAV_ROOT;
  const candidates = JSON.parse(fs.readFileSync(process.env.RB_NAV_CANDIDATES, 'utf8'));
  const inside = file => {
    const relative = path.relative(root, file);
    return relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
  };
  const moduleOf = file => path.relative(root, file).replaceAll('\\\\','/').split('/src/main/java/')[0];
  let phase = 'importing', choices = [], index = 0, lastCommand = -1, error = null, sequence = 0;
  let attemptedCandidates = 0, resolvedDefinitions = 0, knownCallResolved = false;
  const publish = () => {
    const active = vscode.window.activeTextEditor;
    const snapshot = api.java.workbench.getSnapshot?.();
    const value = { phase, error, javaReady: api.java.getState().ready,
      projects: snapshot?.projects?.length || 0,
      sourceRoots: (snapshot?.projects || []).reduce((count, project) => count + (project.sourceRoots?.length || 0), 0),
      selectedCategories: choices.map(item => item.category), index,
      attemptedCandidates, resolvedDefinitions, knownCallResolved,
      activeUri: active?.document.uri.toString(),
      activeLine: active?.selection.active.line, activeCharacter: active?.selection.active.character,
      editorModifier: vscode.workspace.getConfiguration('editor').get('multiCursorModifier') };
    const destination = process.env.RB_NAV_MONITOR + '.' + String(++sequence).padStart(8, '0') + '.json';
    fs.writeFileSync(destination, JSON.stringify(value), { flag: 'wx' });
  };
  const select = async () => {
    try {
      phase = 'selecting'; publish();
      const chosen = new Map();
      for (const candidate of candidates) {
        if (chosen.size >= 4) break;
        attemptedCandidates++;
        const uri = vscode.Uri.file(candidate.file);
        const doc = await vscode.workspace.openTextDocument(uri);
        const point = new vscode.Position(candidate.line, candidate.character);
        const locations = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', uri, point) || [];
        if (locations.length) resolvedDefinitions++;
        for (const location of locations) {
          const targetUri = location.targetUri || location.uri;
          const range = location.targetSelectionRange || location.targetRange || location.range;
          if (!targetUri || !range) continue;
          if (candidate.knownTarget) {
            if (targetUri.scheme !== 'file' ||
                path.relative(candidate.knownTarget.file, targetUri.fsPath) !== '' ||
                range.start.line !== candidate.knownTarget.line) continue;
            knownCallResolved = true;
          }
          const local = targetUri.scheme === 'file' && inside(targetUri.fsPath);
          const sameFile = local && path.relative(candidate.file, targetUri.fsPath) === '';
          if (sameFile && range.start.line === candidate.line &&
              Math.abs(range.start.character - candidate.character) < candidate.symbol.length) continue;
          const category = local ? sameFile ? 'same-file' :
            moduleOf(candidate.file) === moduleOf(targetUri.fsPath) ? 'same-module' : 'cross-module' : 'external';
          if (chosen.has(category)) continue;
          chosen.set(category, { ...candidate, category, targetUri: targetUri.toString(),
            targetLine: range.start.line, targetCharacter: range.start.character });
          choices = [...chosen.values()]; publish();
          break;
        }
      }
      fs.writeFileSync(process.env.RB_NAV_CHOICES, JSON.stringify(choices), { flag: 'wx' });
      phase = 'ready'; publish();
    } catch (cause) {
      error = String(cause.stack || cause); phase = 'failed'; publish();
    }
  };
  let selecting = false, busy = false;
  const timer = setInterval(async () => {
    if (fs.existsSync(process.env.RB_NAV_QUIT)) {
      clearInterval(timer);
      await vscode.commands.executeCommand('workbench.action.quit');
      return;
    }
    if (busy) return;
    busy = true;
    try {
      if (!selecting && api.java.getState().ready) {
        selecting = true;
        select();
      }
      const commandBase = process.env.RB_NAV_COMMAND;
      const commandNames = fs.readdirSync(path.dirname(commandBase)).filter(name =>
        name.startsWith(path.basename(commandBase) + '.') && /\\.\\d{8}\\.json$/.test(name)).sort();
      if (phase === 'ready' && commandNames.length) {
        const command = JSON.parse(fs.readFileSync(path.join(path.dirname(commandBase), commandNames.at(-1)), 'utf8'));
        if (command.sequence !== lastCommand && Number.isInteger(command.caseIndex) && choices[command.caseIndex]) {
          lastCommand = command.sequence;
          index = command.caseIndex;
          const selected = choices[index];
          const uri = vscode.Uri.file(selected.file);
          const editor = await vscode.window.showTextDocument(uri);
          const point = new vscode.Position(selected.line, selected.character);
          editor.selection = new vscode.Selection(point, point);
          editor.revealRange(new vscode.Range(point, point), vscode.TextEditorRevealType.InCenter);
          publish();
        }
      }
      if (phase !== 'selecting') publish();
    } catch (cause) {
      error = String(cause.stack || cause); phase = 'failed'; publish();
    } finally { busy = false; }
  }, 700);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
};
`);
if (process.env.RB_NAV_GENERATE_ONLY === '1') {
  console.log('Private Java navigation driver generated in ignored evidence.');
  process.exit(0);
}

const allowed = new Set(['SYSTEMROOT','WINDIR','SYSTEMDRIVE','PATH','PATHEXT','COMSPEC',
  'TEMP','TMP','USERPROFILE','APPDATA','LOCALAPPDATA','PROGRAMDATA','PROGRAMFILES',
  'PROGRAMFILES(X86)','COMMONPROGRAMFILES','OS','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS']);
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.has(name.toUpperCase())));
Object.assign(env, { RB_NAV_ROOT: privateRoot, RB_NAV_CANDIDATES: candidatesFile,
  RB_NAV_CHOICES: choicesFile, RB_NAV_COMMAND: commandFile, RB_NAV_MONITOR: monitorBase,
  RB_NAV_QUIT: quit, GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });

const waitFor = async (probe, timeout, message) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await probe();
    if (value) return value;
    await delay(250);
  }
  throw Error(message);
};
const readMonitor = () => {
  const files = fs.readdirSync(evidence).filter(name => /^monitor\.json\.\d{8}\.json$/.test(name)).sort();
  return files.length ? JSON.parse(fs.readFileSync(path.join(evidence, files.at(-1)), 'utf8')) : null;
};
const equalUri = (a, b) => {
  if (a === b) return true;
  try {
    const first = fileURLToPath(a), second = fileURLToPath(b);
    return path.relative(first, second) === '';
  } catch { return false; }
};
const clickPoint = async (page, choice) => waitFor(() => page.evaluate(({ lineText, symbol }) => {
  const normalize = value => value.replace(/\s+/g, '');
  const matches = [...document.querySelectorAll('.editor-instance .view-line')]
    .filter(element => element.getClientRects().length &&
      element.closest('.editor-instance')?.getClientRects().length &&
      normalize(element.textContent) === normalize(lineText));
  if (matches.length !== 1) return null;
  const element = matches[0], offset = element.textContent.indexOf(symbol);
  if (offset < 0 || element.textContent.indexOf(symbol, offset + symbol.length) >= 0)
    throw Error('The selected method name is ambiguous on the visible line.');
  for (let character = offset; character < offset + symbol.length; character++) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let remaining = character;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (remaining < node.textContent.length) {
        const range = document.createRange();
        range.setStart(node, remaining);
        range.setEnd(node, remaining + 1);
        const rect = range.getBoundingClientRect();
        const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
        const target = document.elementFromPoint(x, y);
        const caret = document.caretPositionFromPoint?.(x, y);
        let onToken = false;
        if (caret && element.contains(caret.offsetNode)) {
          const before = document.createRange();
          before.setStart(element, 0);
          before.setEnd(caret.offsetNode, caret.offset);
          const position = before.toString().length;
          onToken = position >= offset && position <= offset + symbol.length;
        }
        if (rect.width > 0 && rect.height > 0 && target?.closest('.monaco-editor') &&
            !target.closest('.monaco-hover, .content-hover') && target.textContent?.includes(symbol) && onToken) {
          return { x, y };
        }
        break;
      }
      remaining -= node.textContent.length;
    }
  }
  return null;
}, { lineText: fs.readFileSync(choice.file, 'utf8').split(/\r?\n/)[choice.line], symbol: choice.symbol }),
5000, 'The selected method token did not become a visible click target.');

async function main() {
  // Deliberately print only counts and an ignored evidence directory, never source or remote text.
  console.log('Private Java navigation evidence: ' + evidence);
  console.log(JSON.stringify({ trackedFiles: tracked.length, trackedJava: javaPaths.length,
    lexicalCandidates: candidates.length, desktopVersion: product.rocketbrainDesktop?.version }));
  const isolated = ['extensions-dir','shared-data-dir','agents-user-data-dir','agents-extensions-dir',
    'agent-plugins-dir','extensions-download-dir'].map(name => '--' + name + '=' + path.join(evidence, name));
  const child = spawn(exe, [privateRoot, '--new-window', '--user-data-dir=' + profile, ...isolated,
    '--extensionDevelopmentPath=' + driver, '--disable-workspace-trust', '--disable-updates',
    '--disable-telemetry', '--disable-gpu', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0'], { windowsHide: true, env });
  let endpoint, exit, browser, page, output = '';
  const capture = data => {
    output = (output + data).slice(-12000);
    endpoint ||= output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', capture);
  child.on('error', error => { exit = { error: error.message }; });
  child.on('exit', code => { exit = { code }; });
  const results = [];
  try {
    await waitFor(() => endpoint || exit, 90000, 'Installed Desktop did not expose DevTools.');
    if (exit) throw Error('Installed Desktop exited during startup.');
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages())
        if (await candidate.locator('.rb-workbench-tool-rail:visible').count()) return candidate;
    }, 90000, 'Installed workbench did not appear.');
    const importDialog = page.getByRole('dialog', { name: 'Import Settings' });
    if (await importDialog.count()) {
      await importDialog.getByRole('button', { name: 'Skip Import' }).click();
      await importDialog.waitFor({ state: 'hidden' });
    } else {
      const overlay = page.locator('.rb-first-run-backdrop:visible');
      if (await overlay.count()) await overlay.getByRole('button', { name: /Skip Import/i }).click();
    }
    const ready = await waitFor(() => {
      const state = readMonitor();
      if (state?.error) throw Error('Java driver failed; see ignored monitor.');
      return state?.phase === 'ready' && state.javaReady && state;
    }, 720000, 'Large project JDT import or method selection did not finish.');
    const choices = JSON.parse(fs.readFileSync(choicesFile, 'utf8'));
    assert.ok(choices.length >= 2, 'Fewer than two Java method-call categories resolved.');
    if (knownCall) assert.equal(ready.knownCallResolved, true,
      'The known project method call did not resolve to its recorded declaration.');
    assert.equal(ready.editorModifier, 'alt', 'Default Ctrl+click gesture was changed.');
    const priority = ['same-module','same-file','cross-module','external'];
    const ordered = choices.map((choice, caseIndex) => ({ choice, caseIndex }))
      .sort((left, right) => priority.indexOf(left.choice.category) - priority.indexOf(right.choice.category));
    for (const [sequence, { caseIndex, choice }] of ordered.entries()) {
      let stage = 'open', hover = 0, longHoverClick = null;
      try {
        fs.writeFileSync(commandFile + '.' + String(sequence).padStart(8, '0') + '.json',
          JSON.stringify({ sequence, caseIndex }), { flag: 'wx' });
        await waitFor(() => equalUri(readMonitor()?.activeUri, pathToFileURL(choice.file).href) &&
          readMonitor()?.index === caseIndex,
        30000, 'The chosen source did not open.');
        await page.evaluate(() => {
          window.__rbNavigationEvents = [];
          if (!window.__rbNavigationProbeInstalled) {
            window.__rbNavigationProbeInstalled = true;
            for (const type of ['mousedown','mouseup','click']) document.addEventListener(type, event => {
              const expected = window.__rbNavigationExpected;
              const line = event.target?.closest('.view-line');
              const normalized = value => value.replace(/\s+/g, '');
              const matching = expected && line &&
                normalized(line.textContent) === normalized(expected.lineText);
              const start = matching ? line.textContent.indexOf(expected.symbol) : -1;
              const caret = document.caretPositionFromPoint?.(event.clientX, event.clientY);
              let tokenHit = false;
              if (start >= 0 && caret && line.contains(caret.offsetNode)) {
                const before = document.createRange();
                before.setStart(line, 0);
                before.setEnd(caret.offsetNode, caret.offset);
                const position = before.toString().length;
                tokenHit = position >= start && position <= start + expected.symbol.length;
              }
              window.__rbNavigationEvents.push({ type, ctrl: event.ctrlKey,
                target: event.target?.tagName,
                targetClass: String(event.target?.className || '').slice(0, 120),
                tokenHit,
                insideHover: Boolean(event.target?.closest('.monaco-hover, .content-hover')) });
            }, true);
          }
        });
        stage = 'click';
        let tokenDown = false;
        for (let attempt = 0; attempt < 3 && !tokenDown; attempt++) {
          const point = await clickPoint(page, choice);
          const hit = await page.evaluate(({ x, y, symbol }) => {
            const element = document.elementFromPoint(x, y);
            return { tag: element?.tagName, className: String(element?.className || '').slice(0, 120),
              insideEditor: Boolean(element?.closest('.monaco-editor')),
              insideHover: Boolean(element?.closest('.monaco-hover, .content-hover')),
              containsSymbol: Boolean(element?.textContent?.includes(symbol)) };
          }, { ...point, symbol: choice.symbol });
          fs.writeFileSync(path.join(evidence, 'hit-' + caseIndex + '.json'), JSON.stringify({ point, hit }));
          assert.ok(hit.insideEditor && !hit.insideHover && hit.containsSymbol,
            'The calculated click point no longer covers the chosen method token.');
          await page.evaluate(expected => {
            window.__rbNavigationEvents = [];
            window.__rbNavigationExpected = expected;
          }, { symbol: choice.symbol,
            lineText: fs.readFileSync(choice.file, 'utf8').split(/\r?\n/)[choice.line] });
          await page.mouse.move(5, 5);
          await page.keyboard.down('Control');
          try {
            await page.mouse.click(point.x, point.y);
          } finally { await page.keyboard.up('Control'); }
          const events = await page.evaluate(() => window.__rbNavigationEvents || []);
          fs.writeFileSync(path.join(evidence, 'pointer-' + caseIndex + '.json'), JSON.stringify(events));
          fs.writeFileSync(path.join(evidence, 'pointer-' + caseIndex + '-attempt-' + attempt + '.json'), JSON.stringify(events));
          tokenDown = events.some(event => event.type === 'mousedown' && event.ctrl &&
            event.tokenHit && !event.insideHover);
        }
        assert.ok(tokenDown, 'Ctrl+click did not land on the selected method token.');
        stage = 'destination';
        const destination = await waitFor(() => {
          const state = readMonitor();
          if (!state?.activeUri || !equalUri(state.activeUri, choice.targetUri)) return null;
          return state.activeLine === choice.targetLine &&
            Math.abs(state.activeCharacter - choice.targetCharacter) <= 3 ? state : null;
        }, 15000, 'Ctrl+click did not open the resolved Java definition.');
        stage = 'back';
        await page.keyboard.press('Control+Alt+ArrowLeft');
        const back = await waitFor(() => {
          const state = readMonitor();
          return state?.activeUri && equalUri(state.activeUri, pathToFileURL(choice.file).href) &&
            state.activeLine === choice.line &&
            Math.abs(state.activeCharacter - choice.character) <= 3 ? state : null;
        }, 10000, 'Ctrl+Alt+Left did not return to the Java call.');
        stage = 'hover';
        await page.mouse.move(5, 5);
        const hoverPoint = await clickPoint(page, choice);
        await page.keyboard.down('Control');
        try {
          await page.mouse.move(hoverPoint.x, hoverPoint.y);
          await delay(600);
          hover = await page.evaluate(() => document.querySelectorAll('.editor-instance .view-line .goto-definition-link').length);
          await page.screenshot({ path: path.join(evidence, 'hover-' + caseIndex + '.png') });
          if (checkLongHoverClick) {
            stage = 'long-hover-click';
            const hit = await page.evaluate(({ x, y }) => {
              const element = document.elementFromPoint(x, y);
              const root = document.querySelector('.monaco-workbench.rb-workbench');
              const card = document.querySelector('.monaco-editor .monaco-resizable-hover');
              return { insideHover: Boolean(element?.closest('.monaco-hover, .content-hover')),
                insideEditor: Boolean(element?.closest('.monaco-editor')),
                rootHasDefinitionLink: Boolean(root?.matches(':has(.editor-instance .goto-definition-link)')),
                cardInsideWorkbench: Boolean(card && root?.contains(card)),
                cardPointerEvents: card ? getComputedStyle(card).pointerEvents : null };
            }, hoverPoint);
            await page.evaluate(() => { window.__rbNavigationEvents = []; });
            await page.mouse.click(hoverPoint.x, hoverPoint.y);
            const events = await page.evaluate(() => window.__rbNavigationEvents || []);
            longHoverClick = { hit, tokenDown: events.some(event => event.type === 'mousedown' &&
              event.ctrl && event.tokenHit && !event.insideHover) };
          }
        } finally { await page.keyboard.up('Control'); }
        if (checkLongHoverClick) {
          assert.ok(longHoverClick?.tokenDown, 'Long-hover Ctrl+click did not land on the method token.');
          await waitFor(() => {
            const state = readMonitor();
            return state?.activeUri && equalUri(state.activeUri, choice.targetUri) &&
              state.activeLine === choice.targetLine &&
              Math.abs(state.activeCharacter - choice.targetCharacter) <= 3;
          }, 15000, 'Long-hover Ctrl+click did not open the resolved definition.');
          await page.keyboard.press('Control+Alt+ArrowLeft');
          await waitFor(() => {
            const state = readMonitor();
            return state?.activeUri && equalUri(state.activeUri, pathToFileURL(choice.file).href) &&
              state.activeLine === choice.line;
          }, 10000, 'Back did not return after long-hover Ctrl+click.');
        }
        const passed = back.activeLine === choice.line;
        results.push({ category: choice.category, passed, hoverLink: hover > 0,
          longHoverClick,
          reachedDefinition: true, navigationBack: true,
          sourceLineRestored: back.activeLine === choice.line,
          targetScheme: choice.targetUri.split(':')[0], targetLine: destination.activeLine });
      } catch (error) {
        results.push({ category: choice.category, passed: false, stage,
          longHoverClick,
          hoverLink: hover > 0, targetScheme: choice.targetUri.split(':')[0],
          activeScheme: readMonitor()?.activeUri?.split(':')[0] || null,
          error: String(error.message || error).slice(0, 250) });
        await page.screenshot({ path: path.join(evidence, 'failed-case-' + caseIndex + '.png') }).catch(() => {});
      }
    }
    const clickReport = {
      desktopVersion: product.rocketbrainDesktop?.version,
      extensionVersion: product.rocketbrainDesktop?.extensionVersion,
      longHoverClickChecked: checkLongHoverClick,
      trackedFiles: tracked.length, trackedJava: javaPaths.length,
      initialJavaProjects: ready.projects, initialSourceRoots: ready.sourceRoots,
      attemptedCandidates: ready.attemptedCandidates,
      resolvedDefinitions: ready.resolvedDefinitions,
      categories: results, clicksPassed: results.every(item => item.passed)
    };
    fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify(clickReport, null, 2));
    assert.ok(results.every(item => item.passed), 'At least one Java Ctrl+click or Back case failed.');
    const model = await waitFor(() => {
      const latest = readMonitor();
      return latest?.projects >= 16 && latest.sourceRoots >= 44 && latest;
    }, 180000, 'Java Projects did not automatically show the imported 16 projects and 44 source roots.');
    fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({ ...clickReport,
      observedJavaProjects: model.projects, observedSourceRoots: model.sourceRoots,
      modelVerified: true, passed: true
    }, null, 2));
    console.log('PASS installed Enterprise Java navigation: ' + JSON.stringify(results.map(item => item.category)));
  } catch (error) {
    fs.writeFileSync(path.join(evidence, 'failure.json'), JSON.stringify({
      error: String(error.stack || error).replaceAll(privateRoot, '[private checkout]'),
      phase: readMonitor()?.phase,
      initialJavaProjects: readMonitor()?.projects,
      initialSourceRoots: readMonitor()?.sourceRoots,
      attemptedCandidates: readMonitor()?.attemptedCandidates,
      resolvedDefinitions: readMonitor()?.resolvedDefinitions,
      completedCategories: results.map(item => item.category)
    }, null, 2));
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(evidence, 'failure.png') }).catch(() => {});
    throw Error('Installed private Java navigation failed; see ignored evidence.');
  } finally {
    fs.writeFileSync(quit, '');
    await waitFor(() => exit, 20000, 'Installed Desktop did not quit cleanly.').catch(() => child.kill());
    await browser?.close().catch(() => {});
    const afterStatus = git('status', '--porcelain=v1');
    if (afterStatus !== beforeStatus) {
      fs.writeFileSync(path.join(evidence, 'checkout-status-changed.json'), JSON.stringify({
        changedEntries: afterStatus.split(/\r?\n/).filter(Boolean).length
      }));
      throw Error('The disposable private checkout changed during the installed navigation check.');
    }
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
