'use strict';

const { toolJavaHome } = require('../../java/bundled-engine');
const { createHash, randomUUID } = require('node:crypto');
const { approvedOrigin, identifier, ownedRoutine, scalarBind } = require('./probe-transport');
const { OracleProbeSession } = require('./probe-session');
const { createOracleProbeJdbcTransport } = require('./probe-jdbc');
const { makeOracleProbeAdapter } = require('./probe-debug-adapter');
const { breakpointProperties } = require('./probe-breakpoint-properties');
const { editorReference } = require('./probe-expression');
const { anonymousProcedureCall, targetForAnonymousCall, captureAnonymousProcedure } = require('./probe-anonymous-call');

const DEBUG_TYPE = 'rocketbrain-oracle-probe';
const selected = 'rocketbrain.oracleSourceReady';
const local = uri => uri?.scheme === 'file' && !uri.authority;
const sha = text => createHash('sha256').update(text).digest('hex');
const breakpointFields = [
  { field: 'condition', label: 'Condition', prompt: 'Enter a Boolean scalar expression. Clear to remove the condition.' },
  { field: 'hitCondition', label: 'Pass Count', prompt: 'Act on every Nth matching hit. Clear to consider all matches.' },
  { field: 'logMessage', label: 'Log Message', prompt: 'Log without suspending. Use {scalar expression} to include a value. Clear to stop normally.' }
];

function savedSql(document) {
  if (!document || document.isClosed || document.isDirty || !local(document.uri) ||
      !['sql', 'rocketbrain-jdbc'].includes(document.languageId)) return;
  const text = document.getText().replace(/\r\n/g, '\n');
  if (Buffer.byteLength(text) > 256 * 1024 || /\r|\0/.test(text)) return;
  return text;
}

function routineSource(document) {
  const text = savedSql(document);
  if (text === undefined) return;
  const match = /^\s*(PROCEDURE|FUNCTION)\s+([A-Z][A-Z0-9_$#]*)(?=\s|\()/iu.exec(text);
  if (!match || !identifier.test(match[2].toUpperCase())) return;
  return { type: match[1].toUpperCase(), name: match[2].toUpperCase(), text, sourceHash: sha(text) };
}

function contextualSource(document) {
  const routine = routineSource(document);
  if (routine) return routine;
  const text = savedSql(document);
  const call = anonymousProcedureCall(text);
  if (call) return { call, text, sourceHash: sha(text) };
}

function endpoint(value) {
  const { name, driver, port, service, container, database, login, variables = [], skipStepInto = [] } = value || {};
  if (typeof name !== 'string' || !name.trim() || name.length > 100 ||
      typeof driver !== 'string' || !driver.trim() || !Number.isInteger(port) || port < 1 || port > 65535 ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(service || '') ||
      ![container, database, login].every(item => typeof item === 'string' && identifier.test(item)) ||
      !Array.isArray(variables) || variables.length > 64 ||
      !variables.every(item => typeof item === 'string' && identifier.test(item.toUpperCase())) ||
      !Array.isArray(skipStepInto) || skipStepInto.length > 64 ||
      !skipStepInto.every(item => typeof item === 'string' && identifier.test(item.toUpperCase()))) return;
  return Object.freeze({ name, driver, port, service, container, database, owner: login,
    variables: Object.freeze(variables.map(item => item.toUpperCase())),
    skipStepInto: Object.freeze(skipStepInto.map(item => item.toUpperCase())) });
}

function registerOracleProbeWorkbench(vscode, { jdbc, getMode, createTransport = createOracleProbeJdbcTransport,
  createSession = (transport, origin, options) => new OracleProbeSession(transport, origin, options) }) {
  const sessions = new Map();
  const pending = new Map();
  const reservations = new Map();
  const marker = vscode.window.createTextEditorDecorationType({
    isWholeLine: true, overviewRulerColor: new vscode.ThemeColor('debugIcon.breakpointForeground'),
    after: { contentText: '  One-shot breakpoint', color: new vscode.ThemeColor('debugIcon.breakpointForeground') }
  });
  const disabledMarker = vscode.window.createTextEditorDecorationType({
    after: { contentText: '  Disabled one-shot breakpoint', color: new vscode.ThemeColor('descriptionForeground') }
  });
  let disposed = false, picking = false, editingBreakpoint = false;
  let staged;
  const configuration = () => vscode.workspace.getConfiguration('rocketbrain.oracle');
  const trusted = () => !disposed && vscode.workspace.isTrusted && getMode() === 'datagrip';
  const configured = () => {
    const values = configuration().get('probeProfiles', []);
    return Array.isArray(values) && values.length <= 16 ? values.map(endpoint).filter(Boolean) : [];
  };
  const approvedDrivers = () => jdbc.list().flatMap(profile =>
    profile.versions.filter(version => version.id === profile.selectedVersion &&
      ['oracle.jdbc.OracleDriver', 'oracle.jdbc.driver.OracleDriver'].includes(version.driverClass) &&
      !version.libraries.length).map(version => ({ profile, version })));

  function renderBreakpoints() {
    if (disposed) return;
    for (const editor of vscode.window.visibleTextEditors) {
      const document = editor.document;
      const reserved = trusted() && reservations.get(document.uri.fsPath);
      const enabled = [], disabled = [];
      if (reserved && routineSource(document)?.sourceHash === reserved.sourceHash) {
        for (const [line, isEnabled] of reserved.lines) {
          if (line > document.lineCount) continue;
          (isEnabled ? enabled : disabled).push(document.lineAt(line - 1).range);
        }
      }
      editor.setDecorations(marker, enabled);
      editor.setDecorations(disabledMarker, disabled);
    }
  }

  function refresh() {
    if (staged && !staged.isCurrent()) void discardStaged(staged);
    renderBreakpoints();
    return vscode.commands.executeCommand('setContext', selected, Boolean(trusted() &&
      contextualSource(vscode.window.activeTextEditor?.document)));
  }

  async function discardStaged(plan) {
    if (staged !== plan) return;
    staged = undefined;
    plan.clearPassword();
    await plan.probe.stop();
  }

  function ordinaryBreakpoint(path, line) {
    return vscode.debug.breakpoints.find(item => local(item.location?.uri) &&
      item.location.uri.fsPath === path && item.location.range.start.line === line - 1);
  }

  function reservedLine(path, sourceHash, line) {
    const saved = reservations.get(path);
    return saved?.sourceHash === sourceHash ? saved.lines.get(line) : undefined;
  }

  function forgetReservation(path, sourceHash, line) {
    const saved = reservations.get(path);
    if (saved?.sourceHash !== sourceHash) return;
    saved.lines.delete(line);
    if (saved.lines.size === 0) reservations.delete(path);
    renderBreakpoints();
  }

  function saveReservation({ path, hash, line }, enabled) {
    if (enabled === undefined) return forgetReservation(path, hash, line);
    let saved = reservations.get(path);
    if (saved?.sourceHash !== hash) {
      saved = { sourceHash: hash, lines: new Map() };
      reservations.set(path, saved);
    }
    saved.lines.set(line, enabled);
    renderBreakpoints();
  }

  function availableReservations(path, hash) {
    const saved = reservations.get(path);
    if (saved?.sourceHash !== hash) return [];
    const available = [];
    for (const [line, enabled] of saved.lines) {
      if (ordinaryBreakpoint(path, line)) forgetReservation(path, hash, line);
      else if (enabled) available.push(line);
    }
    return available;
  }

  async function chooseRecipe(forcePicker) {
    const drivers = approvedDrivers();
    const choices = configured().flatMap(recipe => {
      const matches = drivers.filter(driver => driver.profile.name === recipe.driver);
      return matches.length === 1 ? [{ label: recipe.name, description: recipe.container, recipe, ...matches[0] }] : [];
    });
    if (!choices.length) {
      const open = 'Open Settings';
      if (await vscode.window.showInformationMessage('Choose an approved Oracle JDBC driver and add its Oracle Probe profile in Settings.', open) === open) {
        await vscode.commands.executeCommand('workbench.action.openSettings', '@id:rocketbrain.oracle.probeProfiles');
      }
      return;
    }
    return !forcePicker && choices.length === 1 ? choices[0] :
      vscode.window.showQuickPick(choices, { title: 'Oracle Debug Configurations' });
  }

  async function startDebug(plan) {
    const token = randomUUID();
    pending.set(token, plan);
    try {
      return await vscode.debug.startDebugging(vscode.workspace.getWorkspaceFolder(plan.document.uri), {
        type: DEBUG_TYPE, request: plan.request, name: plan.name, rocketbrainLaunchToken: token
      });
    } finally {
      if (pending.delete(token)) {
        plan.clearPassword();
        await plan.probe.stop();
      }
    }
  }

  async function attach() {
    if (!trusted() || picking || sessions.size || pending.size || vscode.debug.activeDebugSession) return;
    if (staged && (!staged.isCurrent() || !staged.live())) await discardStaged(staged);
    const target = staged;
    if (!target) {
      const start = 'Start Target for Attachment';
      const available = routineSource(vscode.window.activeTextEditor?.document) ? [start] : [];
      if (await vscode.window.showInformationMessage('Start an Oracle target for attachment from a saved routine first.', ...available) === start) {
        return launch(false, true);
      }
      return;
    }

    picking = true;
    try {
      const connect = { label: target.label, detail: target.detail, description: 'Attach to target' };
      const cancel = { label: 'Cancel Waiting Target' };
      const choice = await vscode.window.showQuickPick([connect, cancel], { title: 'Attach to Process' });
      if (staged !== target) return;
      if (choice === cancel || !target.isCurrent() || !target.live()) return await discardStaged(target);
      if (choice !== connect) return;
      staged = undefined;
      return await startDebug(target);
    } finally { picking = false; }
  }

  async function launch(forcePicker, waitForAttach = false) {
    if (!trusted() || picking || sessions.size || pending.size || vscode.debug.activeDebugSession) return;
    if (staged) throw Error('Attach to or cancel the waiting Oracle target first.');
    const document = vscode.window.activeTextEditor?.document;
    const readSource = waitForAttach ? routineSource : contextualSource;
    const source = readSource(document);
    if (!source || !vscode.workspace.getWorkspaceFolder(document.uri)) {
      throw Error(waitForAttach ? 'Open a saved SQL file containing the deployed standalone Oracle routine source.' :
        'Open a saved Oracle routine source or a block with direct procedure calls and scalar literals.');
    }
    picking = true;
    try {
      const choice = await chooseRecipe(forcePicker);
      if (!choice) return;
      const { recipe, profile, version } = choice;
      const javaHome = toolJavaHome(vscode);
      if (typeof javaHome !== 'string' || !javaHome) throw Error('Set the Rocketbrain JDK for Oracle debugging.');
      const origin = approvedOrigin({
        id: profile.id, revision: version.id, service: recipe.service, container: recipe.container,
        database: recipe.database, owner: recipe.owner
      });
      const target = source.call ? targetForAnonymousCall(source.call, origin.owner) :
        ownedRoutine({ ...source, owner: origin.owner }, origin.owner);
      const isCurrent = () => trusted() && !document.isClosed && !document.isDirty &&
        Boolean(vscode.workspace.getWorkspaceFolder(document.uri)) &&
        readSource(document)?.sourceHash === source.sourceHash &&
        configured().some(item => JSON.stringify(item) === JSON.stringify(recipe)) &&
        approvedDrivers().some(item => item.profile.id === origin.id && item.version.id === origin.revision &&
          item.version.sha256 === version.sha256 && item.version.jar === version.jar);

      let args = source.call?.args;
      if (!args) {
        const input = await vscode.window.showInputBox({
          title: 'Oracle routine arguments', value: '[]', placeHolder: '[{"type":"NUMBER","value":"7"}]',
          ignoreFocusOut: true, password: true,
          validateInput(raw) {
            try {
              if (Buffer.byteLength(raw) > 256 * 1024) throw Error();
              const args = JSON.parse(raw);
              if (!Array.isArray(args) || args.length > 64) throw Error();
              args.forEach(scalarBind);
            } catch { return 'Enter an array of up to 64 typed NUMBER or VARCHAR2 arguments.'; }
          }
        });
        if (input === undefined || !isCurrent()) return;
        args = JSON.parse(input).map(scalarBind);
      }
      let password = await vscode.window.showInputBox({ title: 'Oracle password', password: true, ignoreFocusOut: true });
      if (!password || !isCurrent()) return;

      const sequence = target.sequence;
      const start = waitForAttach ? 'Start Target' : sequence ? 'Debug Routines' : 'Debug Routine';
      const approval = waitForAttach ? 'Start this Oracle routine and wait for a debugger to attach?' :
        sequence ? 'Run the deployed Oracle procedures in this order under the debugger?' : 'Run the deployed Oracle routine under the debugger?';
      const entries = sequence ? sequence.map(call => [target.owner, target.name, call.entry].join('.')) :
        [[target.owner, target.name, target.entry].filter(Boolean).join('.')];
      if (await vscode.window.showWarningMessage(approval,
        { modal: true, detail: [...entries, recipe.service + ' / ' + recipe.container,
          ...(source.call ? ['Call arguments come from the saved Oracle block. The debugger opens the deployed procedure source.'] : []),
          'Calls use a private Oracle session. Changes explicitly committed by the routine can persist.'].join('\n') }, start) !== start ||
          !isCurrent()) return;
      const transport = createTransport({ async resolveProfile(id, revision, signal) {
        signal.throwIfAborted();
        if (!isCurrent() || id !== origin.id || revision !== origin.revision || !password) {
          throw Error('The approved Oracle source or configuration changed.');
        }
        return { id, revision, service: origin.service, user: origin.owner, host: '127.0.0.1',
          port: recipe.port, javaHome, driver: { jar: version.jar, sha256: version.sha256 }, password };
      } });
      const captured = source.call ? await captureAnonymousProcedure(transport, origin, source.call) :
        { routine: target, text: source.text };
      if (!isCurrent()) return;
      const { routine } = captured;
      const probe = createSession(transport, origin, { skipStepInto: recipe.skipStepInto });
      const request = waitForAttach ? 'attach' : 'launch';
      const plan = {
        request, document, probe, isCurrent,
        name: recipe.name + ' · ' + [routine.name, routine.entry].filter(Boolean).join('.') + (sequence ? ' (' + sequence.length + ' procedures)' : ''),
        clearPassword: () => { password = undefined; },
        create: () => {
          const adapter = makeOracleProbeAdapter(vscode, probe, {
            request, routine, source: captured.text, ...(!source.call && { sourcePath: document.uri.fsPath }),
            variables: recipe.variables, arguments: args,
            ...(!source.call && {
              temporaryLines: () => availableReservations(document.uri.fsPath, source.sourceHash),
              onTemporaryRetired: line => forgetReservation(document.uri.fsPath, source.sourceHash, line)
            })
          });
          return { adapter, document, sourceHash: source.sourceHash, isCurrent, clearPassword: plan.clearPassword };
        }
      };
      if (!waitForAttach) return await startDebug(plan);

      try {
        const waiting = await probe.startForAttach(routine, args);
        const target = {
          ...plan,
          label: routine.owner + '.' + routine.name,
          detail: recipe.name + ' · ' + recipe.service + ' / ' + recipe.container,
          live: () => probe.phase === 'awaiting-attach' && waiting.expiresAt > Date.now()
        };
        if (!isCurrent() || !target.live()) throw Error('The Oracle target did not remain available for attachment.');
        staged = target;
        void waiting.targetFinished.then(() => discardStaged(target));
        void vscode.window.showInformationMessage('Oracle target is waiting. Use Attach to Process before it expires.');
        return true;
      } catch (error) {
        plan.clearPassword();
        await probe.stop();
        throw error;
      }
    } finally { picking = false; }
  }

  async function evaluate(fromEditor) {
    const active = vscode.debug.activeDebugSession;
    if (!trusted() || !sessions.has(active?.id)) return;
    let expression;
    let edit;
    if (fromEditor) {
      const editor = vscode.window.activeTextEditor;
      const selection = editor?.selection;
      const range = selection?.isEmpty ? editor.document.getWordRangeAtPosition(selection.active, editorReference) : selection;
      if (range) {
        expression = editor.document.getText(range).trim();
        edit = { editor, selection, version: editor.document.version };
      }
      if (expression === undefined) return;
    }
    const stack = await active.customRequest('stackTrace', { threadId: 1, startFrame: 0, levels: 1 });
    const frame = stack?.stackFrames?.[0];
    const frameId = frame?.id;
    if (!Number.isInteger(frameId)) throw Error('Choose a paused Oracle routine frame.');
    if (!fromEditor) expression = await vscode.window.showInputBox({
      title: 'Evaluate Expression', placeHolder: 'Example: (v_total + 1) * 2'
    });
    if (expression === undefined) return;
    if (!expression.trim() || Buffer.byteLength(expression, 'utf8') > 1024) {
      throw Error('Choose a scalar expression in the current Oracle frame.');
    }
    if (!trusted() || vscode.debug.activeDebugSession !== active || !sessions.has(active.id)) return;
    const result = await active.customRequest('evaluate', { expression, frameId, context: fromEditor ? 'hover' : 'watch' });
    if (disposed || vscode.debug.activeDebugSession !== active || typeof result?.result !== 'string') return;
    if (result.type === 'RECORD' && Number.isInteger(result.variablesReference) && result.variablesReference > 0) {
      return presentRecord(active, frame, result.variablesReference, expression, edit);
    }
    await vscode.window.showInformationMessage(expression + ' = ' + result.result);
  }

  async function presentRecord(active, frame, reference, expression, edit) {
    const owned = sessions.get(active.id);
    if (!owned || !trusted()) return;
    const expiry = new vscode.CancellationTokenSource();
    const listeners = [
      owned.adapter.onDidSendMessage(message => {
        if (message.type === 'event' && ['continued', 'stopped', 'terminated'].includes(message.event)) expiry.cancel();
      }),
      vscode.debug.onDidChangeActiveDebugSession(session => {
        if (session?.id !== active.id) expiry.cancel();
      })
    ];
    if (vscode.debug.onDidChangeActiveStackItem) {
      listeners.push(vscode.debug.onDidChangeActiveStackItem(item => {
        if (item?.session?.id !== active.id || Number.isInteger(item.frameId) && item.frameId !== frame.id) expiry.cancel();
      }));
    }
    const currentSession = () => !disposed && trusted() && !expiry.token.isCancellationRequested &&
      vscode.debug.activeDebugSession === active && sessions.get(active.id) === owned;
    const matchesCaret = () => /^[A-Za-z][A-Za-z0-9_]*$/u.test(expression) && edit?.selection.isEmpty &&
      edit.editor === vscode.window.activeTextEditor && edit.editor.document.version === edit.version &&
      edit.editor.selection.isEqual(edit.selection);
    async function currentFrame() {
      if (!currentSession()) return false;
      const current = await active.customRequest('stackTrace', { threadId: 1, startFrame: 0, levels: 1 });
      return currentSession() && current?.stackFrames?.[0]?.id === frame.id;
    }
    try {
      if (matchesCaret()) {
        const uri = edit.editor.document.uri;
        const debugSource = new URLSearchParams(uri.query);
        const matchesSource = uri.scheme === 'file' && frame.source?.path === uri.fsPath ||
          uri.scheme === 'debug' && debugSource.get('session') === active.id &&
            Number(debugSource.get('ref')) === frame.source?.sourceReference;
        if (matchesSource) {
          if (await currentFrame() && matchesCaret()) return await vscode.commands.executeCommand('editor.debug.action.showDebugHover');
          return;
        }
      }
      const fields = await active.customRequest('variables', { variablesReference: reference });
      if (!Array.isArray(fields?.variables) || !await currentFrame()) return;
      return await vscode.window.showQuickPick(fields.variables.map(field => ({
        label: field.name, description: field.value, detail: field.type
      })), { title: expression + ' · RECORD', matchOnDescription: true }, expiry.token);
    } catch (error) {
      if (currentSession()) throw error;
    } finally {
      for (const listener of listeners) listener.dispose();
      expiry.dispose();
    }
  }

  function step(action) {
    const active = vscode.debug.activeDebugSession;
    const owned = sessions.get(active?.id);
    if (!trusted() || !owned) return;
    if (action === 'forceStepOver' || action === 'forceStepInto') return active.customRequest('rocketbrain/' + action);

    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    if (owned.document !== document || routineSource(document)?.sourceHash !== owned.sourceHash) {
      throw Error('Open the exact deployed Oracle routine source captured for this debug session.');
    }
    return active.customRequest('rocketbrain/' + action, {
      source: { path: document.uri.fsPath }, line: editor.selection.active.line + 1
    });
  }

  async function smartStep() {
    const active = vscode.debug.activeDebugSession;
    const owned = sessions.get(active?.id);
    if (!trusted() || !owned?.isCurrent()) return;
    const { suspension, targets } = await active.customRequest('rocketbrain/stepTargets');
    if (!targets.length) {
      await vscode.window.showInformationMessage('No unambiguous, explicitly qualified Oracle routine call is available on the paused line.');
      return;
    }
    const choices = targets.map(target => ({
      label: target.name, description: target.type, detail: 'Line ' + target.line + ', column ' + target.column
    }));
    const selected = choices.length === 1 ? choices[0] :
      await vscode.window.showQuickPick(choices, { title: 'Smart Step Into' });
    if (!selected || !trusted() || vscode.debug.activeDebugSession !== active || sessions.get(active.id) !== owned ||
        !owned.isCurrent()) return;
    return active.customRequest('rocketbrain/smartStepInto', { name: selected.label, suspension });
  }

  function breakpointTarget() {
    if (!trusted() || picking) return;
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    const source = routineSource(document);
    if (!source || !vscode.workspace.getWorkspaceFolder(document.uri)) return;
    const active = vscode.debug.activeDebugSession;
    const owned = sessions.get(active?.id);
    if ((!active && sessions.size) || active && (!owned || owned.document !== document || owned.sourceHash !== source.sourceHash)) return;
    return { active, document, path: document.uri.fsPath, hash: source.sourceHash, line: editor.selection.active.line + 1 };
  }

  async function updateTemporary(target, enabled) {
    const { active, document, path, hash, line } = target;
    const previous = reservedLine(path, hash, line);
    if (enabled === true && ordinaryBreakpoint(path, line)) {
      throw Error('An ordinary breakpoint is already set on this line.');
    }
    if (enabled === true && previous === undefined &&
        [...reservations.values()].reduce((count, item) => count + item.lines.size, 0) >= 256) {
      throw Error('Remove another one-shot breakpoint before adding more.');
    }
    const currentSource = () => !disposed && routineSource(document)?.sourceHash === hash;
    // Register before arming so a hit can remove it even before the DAP response reaches this workbench.
    if (enabled === true) saveReservation(target, true);
    try {
      if (active) await active.customRequest('rocketbrain/setTemporaryBreakpoint', {
        source: { path }, line, enabled: enabled === true
      });
    } catch (error) {
      if (enabled === true && currentSource() && reservedLine(path, hash, line) === true) {
        saveReservation(target, previous);
      }
      throw error;
    }
    if (enabled !== true && currentSource()) saveReservation(target, enabled);
  }

  async function changeBreakpoint(edit) {
    if (editingBreakpoint) return;
    const target = breakpointTarget();
    if (!target) return;
    editingBreakpoint = true;
    try {
      const { path, hash, line } = target;
      const temporary = reservedLine(path, hash, line);
      if (!edit) return await updateTemporary(target, temporary === undefined ? true : undefined);
      const ordinary = ordinaryBreakpoint(path, line);
      if (!ordinary && temporary === undefined) return await vscode.commands.executeCommand('workbench.debug.action.focusBreakpointsView');
      const choices = [{ label: (ordinary?.enabled ?? temporary) ? 'Disable Breakpoint' : 'Enable Breakpoint', action: 'enabled' }];
      if (ordinary) choices.push(...breakpointFields.map(item => ({ ...item, description: ordinary[item.field] ? 'Set' : undefined })));
      else choices.push({ label: 'Remove One-shot Breakpoint', action: 'remove' });
      function sameTarget() {
        const current = breakpointTarget();
        return current?.document === target.document && current.hash === hash &&
          current.line === line && current.active === target.active;
      }
      const choice = await vscode.window.showQuickPick(choices, { title: 'Oracle Breakpoint · Line ' + line });
      if (!choice || !sameTarget()) return;
      if (!ordinary) {
        if (reservedLine(path, hash, line) !== temporary) return;
        await updateTemporary(target, choice.action === 'remove' ? undefined : !temporary);
        return;
      }
      if (ordinaryBreakpoint(path, line) !== ordinary) return;
      const fields = { condition: ordinary.condition, hitCondition: ordinary.hitCondition, logMessage: ordinary.logMessage };
      if (choice.field) {
        const validateInput = value => {
          try { breakpointProperties({ ...fields, [choice.field]: value }); }
          catch (error) { return error.message; }
        };
        const input = await vscode.window.showInputBox({
          title: 'Oracle Breakpoint · ' + choice.label, prompt: choice.prompt,
          value: fields[choice.field] || '', validateInput
        });
        if (input === undefined || !sameTarget() || ordinaryBreakpoint(path, line) !== ordinary) return;
        const message = validateInput(input);
        if (message) throw Error(message);
        const value = input.trim() ? input : undefined;
        if (fields[choice.field] === value) return;
        fields[choice.field] = value;
      }
      const enabled = choice.action === 'enabled' ? !ordinary.enabled : ordinary.enabled;
      const replacement = new vscode.SourceBreakpoint(ordinary.location, enabled,
        fields.condition, fields.hitCondition, fields.logMessage, ordinary.mode);
      vscode.debug.removeBreakpoints([ordinary]);
      vscode.debug.addBreakpoints([replacement]);
    } finally { editingBreakpoint = false; }
  }

  function handle(name, action) {
    return vscode.commands.registerCommand(name, async () => {
      try { return await action(); }
      catch (error) { if (!disposed) await vscode.window.showErrorMessage('Oracle Debug: ' + error.message); }
    });
  }

  // Register the host-owned debugger before commands. An ownership error is
  // synchronous; leave no Oracle commands or decorations behind if it occurs.
  let adapterFactory;
  try {
    adapterFactory = vscode.debug.registerDebugAdapterDescriptorFactory(DEBUG_TYPE, {
      createDebugAdapterDescriptor(session) {
        const token = session.configuration.rocketbrainLaunchToken;
        const plan = pending.get(token);
        if (!plan?.isCurrent() || plan.request !== session.configuration.request) {
          throw Error('Choose an approved Oracle debugging configuration first.');
        }
        const active = plan.create();
        pending.delete(token);
        sessions.set(session.id, { ...active, session });
        return new vscode.DebugAdapterInlineImplementation(active.adapter);
      }
    });
  } catch (error) {
    marker.dispose();
    disabledMarker.dispose();
    throw error;
  }
  const subscriptions = [
    adapterFactory,
    handle('rocketbrain.oracle.debugRoutine', () => launch(false)),
    handle('rocketbrain.oracle.chooseDebugConfiguration', () => launch(true)),
    handle('rocketbrain.oracle.startTargetForAttach', () => launch(false, true)),
    handle('rocketbrain.oracle.attachProcess', attach),
    handle('rocketbrain.oracle.evaluateScalar', () => evaluate(false)),
    handle('rocketbrain.oracle.quickEvaluateScalar', () => evaluate(true)),
    handle('rocketbrain.oracle.forceStepOver', () => step('forceStepOver')),
    handle('rocketbrain.oracle.smartStepInto', smartStep),
    handle('rocketbrain.oracle.forceStepInto', () => step('forceStepInto')),
    handle('rocketbrain.oracle.forceRunToCursor', () => step('forceRunToCursor')),
    handle('rocketbrain.oracle.runToCursor', () => step('runToCursor')),
    handle('rocketbrain.oracle.toggleTemporaryBreakpoint', () => changeBreakpoint(false)),
    handle('rocketbrain.oracle.editBreakpoint', () => changeBreakpoint(true)),
    vscode.debug.onDidTerminateDebugSession(session => {
      const current = sessions.get(session.id);
      if (!current) return;
      sessions.delete(session.id);
      current.clearPassword();
      current.adapter.dispose();
    }),
    vscode.window.onDidChangeActiveTextEditor(() => { void refresh(); }),
    vscode.window.onDidChangeVisibleTextEditors(renderBreakpoints),
    vscode.workspace.onDidSaveTextDocument(() => { void refresh(); }),
    vscode.workspace.onDidChangeTextDocument(event => {
      for (const entry of sessions.values()) if (entry.document === event.document) void vscode.debug.stopDebugging(entry.session);
      if (event.contentChanges.length) {
        const path = event.document.uri.fsPath;
        const saved = reservations.get(path);
        if (saved && saved.sourceHash !== routineSource(event.document)?.sourceHash) reservations.delete(path);
      }
      void refresh();
    })
  ];

  return {
    refresh,
    dispose() {
      disposed = true;
      for (const plan of pending.values()) {
        plan.clearPassword();
        void plan.probe.stop();
      }
      pending.clear();
      if (staged) void discardStaged(staged);
      reservations.clear();
      marker.dispose();
      disabledMarker.dispose();
      for (const entry of sessions.values()) {
        entry.adapter.dispose();
        entry.clearPassword();
      }
      sessions.clear();
      for (const entry of subscriptions) entry.dispose();
    }
  };
}

function registerOptionalOracleProbeWorkbench(vscode, options, register = registerOracleProbeWorkbench) {
  try {
    return register(vscode, options);
  } catch (error) {
    if (!/DebugAdapterDescriptorFactory can only be registered from the extension that defines the 'rocketbrain-oracle-probe' debugger/i
      .test(String(error?.message ?? error))) throw error;
    void vscode.window.showErrorMessage('Oracle routine debugging could not register in this installation. Java navigation remains available. Reinstall Rocketbrain to repair the bundled debugger manifest.');
    return undefined;
  }
}

module.exports = { DEBUG_TYPE, endpoint, registerOracleProbeWorkbench,
  registerOptionalOracleProbeWorkbench, routineSource, contextualSource };
