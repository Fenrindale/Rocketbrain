'use strict';

const { DEBUG_BUILD, COROUTINE_BUILD, WATCH_BUILD, INDEXED_WATCH_BUILD, KOTLIN_LOCAL_WRITE_BUILD, KOTLIN_FIELD_BUILD, KOTLIN_LINE_BUILDS, EXCEPTION_BUILD } = require('./debug-runtime');
const setting = 'exceptionBreakpoints';
const settingPath = 'rocketbrain.java.' + setting;
const binaryClassName = /^(?:[\p{ID_Start}_$][\p{ID_Continue}_$]*\.)*[\p{ID_Start}_$][\p{ID_Continue}_$]*$/u;
const fields = ['exceptionTypes', 'allowClasses', 'skipClasses'];

function classFilter(value) {
  if (binaryClassName.test(value)) return true;
  if (value.startsWith('*')) return binaryClassName.test(value.slice(1).replace(/^\./, ''));
  if (value.endsWith('*')) return binaryClassName.test(value.slice(0, -1).replace(/\.$/, ''));
  return false;
}

function filterList(value, key) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 24) throw Error('Use up to 24 values for ' + key + '.');
  const valid = key === 'exceptionTypes' ? name => binaryClassName.test(name) : classFilter;
  const items = value.map(name => {
    if (typeof name !== 'string' || name.length > 240 || !valid(name.trim())) {
      const rule = key === 'exceptionTypes' ? 'Use exact Java exception class names (nested types use $).' :
        'Use a Java class name or one leading/trailing wildcard in the throw-site class pattern.';
      throw Error(rule);
    }
    return name.trim();
  });
  return [...new Set(items)];
}

function exceptionPolicy(value) {
  if (value === undefined) value = {};
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key))) {
    throw Error('Configure exceptionTypes, allowClasses and skipClasses for Java exception breakpoints.');
  }
  return Object.fromEntries(fields.map(key => [key, filterList(value[key], key)]));
}

function debugSettings(policy, { javaHome, mode, updated = false, decompiledSources = true, views = {} } = {}) {
  return JSON.stringify({
    hotCodeReplace: mode === 'never' ? 'never' : 'manual',
    logLevel: 'WARNING', javaHome,
    debugSupportOnDecompiledSource: decompiledSources ? 'on' : 'off',
    exceptionFilters: exceptionPolicy(policy),
    exceptionFiltersUpdated: updated,
    ...views
  });
}

function checkEngine(policy, build) {
  if (policy.exceptionTypes.length > 1 && ![DEBUG_BUILD, COROUTINE_BUILD, WATCH_BUILD, INDEXED_WATCH_BUILD, KOTLIN_LOCAL_WRITE_BUILD, KOTLIN_FIELD_BUILD,...KOTLIN_LINE_BUILDS, EXCEPTION_BUILD].includes(build)) {
    throw Error('Multiple Java exception types require the current Rocketbrain Java engine. Run Install and Configure Independent Java Engine to update the debugger.');
  }
}

// The exception breakpoints of the Breakpoints window are the workbench's; what they ask for is held here for the window and given
// to the debugger, not written into the project (IntelliJ IDEA keeps breakpoints out of the project's files). A workspace setting
// written by hand is still read until the window asks for others, and again after it changes.
function createExceptionControls(vscode, { run, ensureTrusted, engineState, hasSessions, output, tell = () => {}, views = () => ({}) }) {
  let queued = Promise.resolve();
  let applied, held, actions = {};
  const config = () => vscode.workspace.getConfiguration?.('rocketbrain.java');
  const get = () => held ?? exceptionPolicy(config()?.get(setting));

  function sync(updated = false) {
    const promise = queued.then(async () => {
      ensureTrusted();
      const policy = get();
      const next = JSON.stringify(policy);
      const needsRefresh = hasSessions() && applied !== next;
      const engine = engineState();
      if (updated && (!needsRefresh || engine.state !== 'running')) return policy;
      checkEngine(policy, engine.debugBuild);
      await run('vscode.java.updateDebugSettings', debugSettings(policy, {
        javaHome: engine.javaHome,
        mode: config()?.get('hotCodeReplace', 'manual'),
        updated: needsRefresh,
        decompiledSources: config()?.get('debugDecompiledSources',true)!==false,
        views: views()
      }));
      applied = next;
      return policy;
    });
    queued = promise.catch(() => {});
    return promise;
  }

  async function update(value) {
    ensureTrusted();
    const policy = exceptionPolicy(value);
    if (engineState().debugBuild) checkEngine(policy, engineState().debugBuild);
    if (!vscode.workspace.workspaceFolders?.length) throw Error('Open a Java workspace to share exception filters with its debug sessions.');
    held = policy;
    return sync(true);
  }

  // A program that starts gets them with its filters, one that runs is told at once.
  async function act(value) {
    const next = exceptionActions(value);
    if (JSON.stringify(next) === JSON.stringify(actions)) return;
    actions = next;
    await tell(next);
  }

  const prompts = {
    exceptionTypes: ['Java exception types', 'Enter comma-separated class names. An empty list matches every exception type.'],
    allowClasses: ['Allowed Java throw sites', 'Enter comma-separated class patterns. If supplied, every pattern must match.'],
    skipClasses: ['Skipped Java throw sites', 'Enter comma-separated throw-site class patterns to exclude.']
  };
  const parse = value => value.trim() ? value.split(',').map(name => name.trim()) : [];
  async function edit() {
    ensureTrusted();
    const existing = get();
    const next = {};
    for (const key of fields) {
      const [title, prompt] = prompts[key];
      const answer = await vscode.window.showInputBox({
        title, prompt, value: existing[key].join(', '),
        validateInput(value) {
          try { filterList(parse(value), key); } catch (error) { return error.message; }
          return undefined;
        }
      });
      if (answer === undefined) return;
      next[key] = parse(answer);
    }
    const policy = await update(next);
    void vscode.window.showInformationMessage('Java exception filters updated. Toggle Caught or Uncaught in Run and Debug to enable them.');
    return policy;
  }

  const listener = vscode.workspace.onDidChangeConfiguration?.(event => {
    if (event.affectsConfiguration(settingPath) && vscode.workspace.isTrusted) {
      held = undefined;
      void sync(true).catch(error => output.appendLine('Java exception filters could not be applied. ' + error.message));
    }
  });
  return { get, update, edit, sync, act, actions: () => actions, dispose() { listener?.dispose(); } };
}

// What a hit of an exception breakpoint stops and logs, by the name of its class; '' stands for any exception.
const EXCEPTION_ACTIONS_REQUEST = 'rocketbrain/exceptionActions';
function exceptionActions(value) {
  const entries = value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : [];
  return Object.fromEntries(entries.filter(([name, told]) => (name === '' || binaryClassName.test(name)) && told && typeof told === 'object').slice(0, 25)
    .map(([name, told]) => [name, Object.fromEntries(['mode', 'condition'].filter(key => typeof told[key] === 'string' && told[key].trim()).map(key => [key, told[key]]))]));
}

module.exports = { createExceptionControls, exceptionPolicy, exceptionActions, debugSettings, classFilter, EXCEPTION_ACTIONS_REQUEST };
