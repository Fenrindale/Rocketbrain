'use strict';

const { classFilter } = require('./debug-exceptions');
const { FORCE_STEP_BUILDS, FORCE_EXECUTION_BUILDS } = require('./debug-runtime');
const { localUri } = require('./dependency-workspace');

const FORCE_STEP_REQUEST = 'rocketbrain/forceStepInto';
const FORCE_OVER_REQUEST = 'rocketbrain/forceStepOver';
const FORCE_CURSOR_REQUEST = 'rocketbrain/forceRunToCursor';

const filters = ['allowClasses', 'skipClasses', 'inactiveClasses', 'classNameFilters'];
const options = ['skipSynthetics', 'skipStaticInitializers', 'skipConstructors', 'useSkipClasses'];
// What the engine does not know: debug-step-into.js and the workbench follow these.
const OWN = { skipSimpleGetters: false, skipClassLoaders: true, alwaysSmart: true, hideFrames: true };

function stepFilterFields(value) {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw Error('Java stepFilters must be an object.');
  const result = {};
  for (const key of filters) {
    if (!Object.hasOwn(value, key)) continue;
    const patterns = value[key];
    if (!Array.isArray(patterns) || patterns.length > 128 || patterns.some(pattern =>
      typeof pattern !== 'string' || pattern.length > 240 || !(classFilter(pattern.trim()) || pattern.trim() === '*'))) {
      throw Error('Use Java class names or leading/trailing wildcards in ' + key + '.');
    }
    result[key] = [...new Set(patterns.map(pattern => pattern.trim()))];
  }
  for (const key of [...options, ...Object.keys(OWN)]) {
    if (!Object.hasOwn(value, key)) continue;
    if (typeof value[key] !== 'boolean') throw Error('Use true or false for ' + key + '.');
    result[key] = value[key];
  }
  // Settings keeps the classes whose box is cleared, and the whole list when its own box is. The debugger gets the rest.
  const { inactiveClasses = [], useSkipClasses = true, skipSimpleGetters, skipClassLoaders, alwaysSmart, hideFrames, ...effective } = result;
  if (effective.skipClasses) effective.skipClasses = useSkipClasses ? effective.skipClasses.filter(pattern => !inactiveClasses.includes(pattern)) : [];
  return effective;
}

function mergeStepFilters(workspace, launch) {
  const result = { ...stepFilterFields(workspace), ...stepFilterFields(launch) };
  if (result.classNameFilters) {
    result.skipClasses = [...new Set([...(result.skipClasses || []), ...result.classNameFilters])];
    delete result.classNameFilters;
  }
  return result;
}

/** What Step Into goes past besides classes: that of launch.json, else that of the settings. */
function stepIntoOptions(workspace, launch) {
  const of = name => [launch?.[name], workspace?.[name], OWN[name]].find(value => typeof value === 'boolean'); return { getters: of('skipSimpleGetters'), loaders: of('skipClassLoaders') };
}
/** What a launch says of them itself. The engine does not get it. */
const ownStepOptions = launch => Object.fromEntries(Object.keys(OWN).filter(name => typeof launch?.[name] === 'boolean').map(name => [name, launch[name]]));

const positiveId = value => Number.isSafeInteger(value) && value > 0;

function stepTargets(response) {
  const targets = response?.targets;
  if (!Array.isArray(targets) || targets.length > 128) return [];
  const choices = new Map();
  for (const item of targets) {
    if (!positiveId(item?.id) || typeof item.label !== 'string' || !item.label.trim() || item.label.length > 1024) continue;
    const coordinates = Object.fromEntries(['line', 'column', 'endLine', 'endColumn'].filter(key => positiveId(item[key]))
      .map(key => [key, item[key]]));
    choices.set(item.id, Object.freeze({ id: item.id, label: item.label.replace(/\s+/g, ' ').trim(), ...coordinates }));
  }
  return [...choices.values()];
}

const isBehind = (target, until) => !target.endLine || !target.endColumn || target.endLine > until.line || target.endLine === until.line && target.endColumn > until.column;

function createSmartStep(vscode, { getState, ensureTrusted, desktop = false }) {
  // Calls end in the order they are made. After the program went into one of them and came back to the line, those up to it are over.
  const passed = new WeakMap();
  const reviews = new WeakMap();
  const available = new WeakMap();
  const requesting = new WeakSet();
  let choosing = false;

  function paused(session, action = 'choosing a step target') {
    ensureTrusted();
    if (!session || session.type !== 'rocketbrain-java' || session.id !== vscode.debug.activeDebugSession?.id) {
      throw Error('Focus a paused Rocketbrain Java session before ' + action + '.');
    }
    const state = getState(session.id);
    if (state?.state !== 'stopped' || state.resuming !== undefined || !positiveId(state.threadId)) {
      throw Error('Pause the Java session before ' + action + '.');
    }
    return state;
  }

  function pausedForTarget(session) {
    const state = paused(session);
    if (state.capabilities?.supportsStepInTargetsRequest !== true) throw Error('The active Java debug adapter does not provide step targets.');
    return { generation: state.stopVersion, threadId: state.threadId };
  }

  function verify(session, expected, frameId) {
    const current = pausedForTarget(session);
    if (current.generation !== expected.generation || current.threadId !== expected.threadId) {
      throw Error('The Java debugger stopped at a different position. Choose a new step target.');
    }
    const focus = vscode.debug.activeStackItem;
    if (focus?.session && (focus.session.id !== session.id || focus.threadId !== expected.threadId ||
        positiveId(focus.frameId) && focus.frameId !== frameId)) {
      throw Error('Select the top frame of the paused Java thread before choosing a step target.');
    }
  }

  /** Hears what the debugger tells the editor: a line that is left or reached anew has all its calls before it. */
  function watch(session, message) {
    const own = passed.get(session); if (!own) return; const { body } = message;
    if (message.type === 'event' && message.event === 'terminated') passed.delete(session);
    else if (message.type === 'event' && message.event === 'stopped') { if (body?.threadId === own.threadId) Object.assign(own, { reason: body.reason, fresh: true }); }
    // The first thing asked after a stop is the frame on top.
    else if (message.type === 'response' && message.command === 'stackTrace' && own.fresh && message.success) {
      own.fresh = false; const frame = body?.stackFrames?.[0], depth = body?.totalFrames;
      if (!frame || !(depth > own.depth || depth === own.depth && frame.line === own.line && frame.name === own.name && own.reason === 'step')) passed.delete(session);
    }
  }

  async function inspect(session = vscode.debug.activeDebugSession) {
    const stop = pausedForTarget(session);
    if (requesting.has(session)) throw Error('Finish the current Java step request first.');
    requesting.add(session);
    available.delete(session);
    try {
      const response = await session.customRequest('stackTrace', { threadId: stop.threadId, startFrame: 0, levels: 1 });
      const frame = response?.stackFrames?.[0];
      if (!positiveId(frame?.id)) throw Error('The paused Java thread has no usable stack frame.');
      verify(session, stop, frame.id);
      const all = stepTargets(await session.customRequest('stepInTargets', { frameId: frame.id })), depth = response.totalFrames, own = passed.get(session);
      const targets = own && own.threadId === stop.threadId && own.depth === depth && own.line === frame.line && own.name === frame.name ? all.filter(target => isBehind(target, own.until)) : all;
      verify(session, stop, frame.id);
      const report = Object.freeze({ frame: frame.name, line: frame.line, targets: Object.freeze(targets) });
      reviews.set(report, { session, stop, frameId: frame.id, depth, file: frame.source?.path });
      available.set(session, report);
      return report;
    } finally {
      requesting.delete(session);
    }
  }

  async function step(report, id) {
    const review = reviews.get(report);
    const choice = review && report.targets.find(item => item.id === id);
    if (!choice) throw Error('Choose a target from the current Java step list.');
    const { session, stop, frameId, depth } = review;
    verify(session, stop, frameId);
    if (requesting.has(session) || available.get(session) !== report) {
      throw Error('The Java step list changed. Choose a new step target.');
    }
    reviews.delete(report);
    available.delete(session);
    requesting.add(session);
    try {
      if (choice.endLine && choice.endColumn && Number.isInteger(depth)) passed.set(session, { threadId: stop.threadId, depth, line: report.line, name: report.frame, until: { line: choice.endLine, column: choice.endColumn } });
      await session.customRequest('stepIn', { threadId: stop.threadId, targetId: choice.id });
      return choice;
    } finally {
      requesting.delete(session);
    }
  }

  /** The desktop marks the calls in the text of the editor. Without such an editor, and elsewhere, they are in a list. */
  async function pick(report) {
    const file = reviews.get(report)?.file;
    if (desktop && typeof file === 'string' && !/^[a-z]{2,}:/iu.test(file) && report.targets.every(target => target.line && target.column && target.endLine && target.endColumn)) {
      const answer = await vscode.commands.executeCommand('rocketbrain.desktop.debug.stepTargets', { uri: vscode.Uri.file(file).toString(), targets: report.targets });
      if (answer) return answer.id === undefined ? undefined : { targetId: answer.id };
    }
    return vscode.window.showQuickPick(report.targets.map(target => ({
        label: target.label,
        description: target.line ? 'Line ' + target.line + (target.column ? ', column ' + target.column : '') : undefined,
        targetId: target.id
      })), { title: 'Step Into a Java Call', matchOnDescription: true });
  }

  async function choose() {
    if (choosing) return;
    choosing = true;
    let report;
    try {
      report = await inspect();
      if (!report.targets.length) throw Error('There are no selectable Java calls at the current stop.');
      // A single call needs no choice.
      const choice = desktop && report.targets.length === 1 ? { targetId: report.targets[0].id } : await pick(report);
      if (choice) return await step(report, choice.targetId);
    } finally {
      const session = report && reviews.get(report)?.session;
      if (session && available.get(session) === report) available.delete(session);
      choosing = false;
    }
  }

  /** Step Into with "Always do smart step into": of several calls in the line one is chosen. False when the usual step is wanted. */
  async function into() {
    if (choosing) return true;
    let report; try { report = await inspect(); } catch { return false; }
    if (report.targets.length < 2) return false;
    choosing = true;
    try {
      const choice = await pick(report); if (choice) await step(report, choice.targetId); return true;
    } finally {
      choosing = false; const session = reviews.get(report)?.session; if (session && available.get(session) === report) available.delete(session);
    }
  }

  async function forceRequest(command, action, label, session, args) {
    const state = paused(session,action);
    const supported = command === FORCE_STEP_REQUEST ? FORCE_STEP_BUILDS.includes(state.debugBuild) :
      FORCE_EXECUTION_BUILDS.includes(state.debugBuild);
    if (!supported) {
      throw Error('This debug session runs an older Java debugger. Restart it to use ' + label + '.');
    }
    const focus = vscode.debug.activeStackItem;
    if (focus?.session && (focus.session.id !== session.id || focus.threadId !== state.threadId)) {
      throw Error('Select the paused Java thread before ' + action + '.');
    }
    if (requesting.has(session)) throw Error('Finish the current Java step request first.');
    available.delete(session);
    requesting.add(session);
    try {
      await session.customRequest(command,{threadId:state.threadId,...args});
    } finally {
      requesting.delete(session);
    }
  }

  const force = (session = vscode.debug.activeDebugSession) =>
    forceRequest(FORCE_STEP_REQUEST,'forcing a step into','Force Step Into',session);
  const forceOver = (session = vscode.debug.activeDebugSession) =>
    forceRequest(FORCE_OVER_REQUEST,'forcing a step over','Force Step Over',session);

  function forceRunToCursor(session = vscode.debug.activeDebugSession) {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    if (document?.languageId !== 'java' || document.isDirty || document.isClosed || !localUri(document.uri) ||
        !vscode.workspace.getWorkspaceFolder(document.uri) || editor.selections.length !== 1 ||
        !editor.selection.isEmpty || document.lineAt(editor.selection.active.line).isEmptyOrWhitespace) {
      throw Error('Place the caret on an executable line of a saved Java workspace file.');
    }
    return forceRequest(FORCE_CURSOR_REQUEST,'forcing a run to the cursor','Force Run to Cursor',session,
      {uri:document.uri.toString(),line:editor.selection.active.line + 1});
  }

  return {inspect,step,choose,into,watch,force,forceOver,forceRunToCursor};
}

module.exports = {createSmartStep,mergeStepFilters,ownStepOptions,stepIntoOptions,stepTargets,FORCE_STEP_REQUEST,FORCE_OVER_REQUEST,FORCE_CURSOR_REQUEST};
