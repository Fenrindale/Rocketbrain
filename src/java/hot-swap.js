'use strict';

// Run | Debugging Actions | Reload Changed Classes, and what Settings > Debugger > HotSwap says of it: whether the project is built before, and
// whether a build that somebody asked for gives its classes to the programs that are debugged. The engine tells with BUILD_COMPLETE that it has
// built, also when there was nothing to compile, and takes the classes that it wrote with redefineClasses.

const fs = require('node:fs/promises');
const path = require('node:path');

const ASK = 'rocketbrain.desktop.debug.reloadClasses', TELL = 'rocketbrain.desktop.debug.hotSwap';
const MODES = ['always', 'never', 'ask'];

/** Whether a folder of the class path has a class that was written after that time. Without folders nobody can tell, as with a program that was attached to. */
async function hasNewClasses({ classPaths = [], modulePaths = [] } = {}, since) {
  let folders = 0;
  async function look(folder) {
    let items; try { items = await fs.readdir(folder, { withFileTypes: true }); } catch { return false; }
    folders++; const inside = [];
    for (const item of items) {
      const file = path.join(folder, item.name); if (item.isDirectory()) inside.push(file);
      else if (item.name.endsWith('.class') && (await fs.stat(file).catch(() => undefined))?.mtimeMs > since) return true;
    }
    for (const folder of inside) if (await look(folder)) return true;
    return false;
  }
  for (const item of new Set([...modulePaths, ...classPaths])) if (!/\.(?:jar|zip|jmod)$/iu.test(item) && await look(item)) return true;
  return !folders;
}

function createHotSwap(vscode, { sessions, debugType, ensureTrusted, build, output, desktop = false, pause = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  const settings = () => vscode.workspace.getConfiguration?.('rocketbrain.java'), option = (name, usual) => settings()?.get('hotSwap.' + name, usual) ?? usual;
  const isOff = () => settings()?.get('hotCodeReplace', 'manual') === 'never';
  const tell = (on, done) => desktop ? vscode.commands.executeCommand(TELL, on, done).then(undefined, () => undefined) : undefined;
  // Until its first stop a program that runs is still "starting".
  const isLive = info => info.session.type === debugType && !info.session.configuration?.noDebug && (['stopped', 'running'].includes(info.state) || info.state === 'starting' && info.started === true);
  const live = () => [...sessions.values()].filter(isLive), isDirty = () => vscode.workspace.textDocuments.some(document => document.languageId === 'java' && document.isDirty);
  // The program that was named or has the focus, else all of them.
  function targetsOf(sessionId) {
    const active = sessions.get(sessionId ?? vscode.debug.activeDebugSession?.id);
    return active && isLive(active) ? [active] : sessionId === undefined ? live() : [];
  }
  async function redefine(info) {
    const now = Date.now(), result = await info.session.customRequest('redefineClasses');
    if (result?.errorMessage) throw new Error(`JVM rejected hot code replacement: ${result.errorMessage}. Structural changes may require restarting the JVM.`);
    info.appliedVersion = info.buildVersion; info.classesAt = now; info.lastHcrResult = { success: true, changedClasses: result?.changedClasses || [] };
    output.appendLine(`Hot code replace applied: ${info.lastHcrResult.changedClasses.join(', ') || 'No pending class changes.'}`);
    return { ...info.lastHcrResult, events: info.hcrEvents.slice(-5) };
  }
  async function reload(targets, builds) {
    let done = false; for (const info of targets) info.reloading = true; await tell(true);
    try {
      if (builds) {
        const { mainClass = '', projectName = '' } = targets[0].session.configuration;
        await build({ mainClass, projectName }); ensureTrusted();
      }
      const left = targets.filter(isLive); if (!left.length) throw new Error('The debug session ended during compilation.');
      const results = []; for (const info of left) results.push(await redefine(info));
      done = true; return results.length === 1 ? results[0] : { success: true, changedClasses: [...new Set(results.flatMap(result => result.changedClasses))], events: results.flatMap(result => result.events) };
    } catch (error) { for (const info of targets) info.lastHcrResult = { success: false, error: error.message }; throw error; }
    finally { for (const info of targets) info.reloading = false; await tell(false, done); }
  }
  async function hotCodeReplace(sessionId) {
    ensureTrusted();
    if (isOff()) throw new Error('Hot code replace is disabled in Rocketbrain Java settings.');
    const targets = targetsOf(sessionId); if (!targets.length) throw new Error('Debug a Java program with Rocketbrain before you reload its classes.');
    if (targets.some(info => info.reloading)) throw new Error('Hot code replacement is already running for this session.');
    if (desktop && isDirty()) await vscode.workspace.saveAll?.(false);
    if (isDirty()) throw new Error('Save Java source changes before applying hot code replacement.');
    return reload(targets, option('buildFirst', true) !== false);
  }
  // The news of the build can come a moment after its answer.
  async function built() {
    const waiting = () => live().filter(info => info.buildVersion > info.appliedVersion && !info.reloading);
    for (let turn = 0; turn < 10; turn++) { const found = waiting(); if (found.length || !live().length) return found; await pause(100); }
    return [];
  }
  /** Build Project, Build Module and Recompile. */
  const builds = {
    started() { if (live().length) void tell(true); },
    async ended(state) {
      if (live().length) void tell(false); if (!desktop || state !== 'succeeded' || isOff() || !live().length) return;
      const now = option('afterBuild', 'ask'), mode = MODES.includes(now) ? now : 'ask'; if (mode === 'never') return;
      const found = []; for (const info of await built()) if (await hasNewClasses(info.session.configuration, info.classesAt ?? 0)) found.push(info);
      if (!found.length) return;
      if (mode === 'ask') {
        const answer = await vscode.commands.executeCommand(ASK, found.map(info => info.session.name)); if (!answer) return;
        if (answer.again === false) await settings()?.update('hotSwap.afterBuild', answer.reload ? 'always' : 'never', vscode.ConfigurationTarget?.Global ?? true);
        if (!answer.reload) return;
      }
      const left = found.filter(isLive); if (left.length) await reload(left, false);
    },
  };
  return { hotCodeReplace, builds };
}

module.exports = { createHotSwap };
