'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { endpoint, registerOracleProbeWorkbench, registerOptionalOracleProbeWorkbench,
  routineSource, contextualSource } = require('../src/db/oracle-debug/probe-workbench');

const recipe = { name: 'Loopback Oracle', driver: 'Approved Thin', port: 1529, service: 'FREEPDB1',
  container: 'FREEPDB1', database: 'FREE', login: 'FIXTURE', variables: ['v_total'] };

function fixture() {
  return { languageId: 'sql', uri: { scheme: 'file', fsPath: '/isolated/workspace/source.sql' },
    lineCount: 4, lineAt: line => ({ range: { start: { line } } }),
    getText: range => range?.sample ?? 'PROCEDURE TEST_# IS\r\nBEGIN\r\n  NULL;\r\nEND;\r\n' };
}

test('a debugger ownership error leaves Oracle commands unregistered and Java activation unblocked', () => {
  const ownership = Error("a DebugAdapterDescriptorFactory can only be registered from the extension that defines the 'rocketbrain-oracle-probe' debugger.");
  let decorationsDisposed = 0, registeredCommands = 0;
  const messages = [];
  const vscode = {
    ThemeColor: class {},
    window: {
      createTextEditorDecorationType: () => ({ dispose() { decorationsDisposed++; } }),
      showErrorMessage(message) { messages.push(message); }
    },
    commands: { registerCommand() { registeredCommands++; return { dispose() {} }; } },
    debug: { registerDebugAdapterDescriptorFactory() { throw ownership; } }
  };
  const options = { jdbc: {}, getMode: () => 'datagrip' };
  assert.equal(registerOptionalOracleProbeWorkbench(vscode, options), undefined);
  assert.equal(decorationsDisposed, 2);
  assert.equal(registeredCommands, 0);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /Java navigation remains available/);
  assert.throws(() => registerOptionalOracleProbeWorkbench(vscode, options,
    () => { throw Error('unexpected registration error'); }), /unexpected registration error/);
});

test('Oracle debugger accepts exact saved standalone source and validated loopback recipe fields', () => {
  const document = fixture();
  const source = routineSource(document);
  assert.equal(source.name, 'TEST_#');
  assert.equal(source.type, 'PROCEDURE');
  assert(!source.text.includes('\r'));
  assert.equal(routineSource({ ...document, isDirty: true }), undefined);
  assert.equal(routineSource({ ...document, getText: () => 'CREATE OR REPLACE PROCEDURE TEST_# IS' }), undefined);
  const block = { ...document, getText: () => "BEGIN fixture.owned_call(7, 'note'); END;\r\n/\r\n" };
  assert.equal(contextualSource(block)?.call.name,'OWNED_CALL');
  assert.equal(contextualSource({ ...block, isDirty:true }),undefined);
  assert.deepEqual(endpoint(recipe).variables, ['V_TOTAL']);
  assert.deepEqual(endpoint({ ...recipe, skipStepInto: ['LOCAL_Callee'] }).skipStepInto, ['LOCAL_CALLEE']);
  assert.equal(endpoint({ ...recipe, skipStepInto: ['OTHER.*'] }), undefined);
  assert.equal(endpoint({ ...recipe, login: 'OTHER; CALL' }), undefined);
  assert.equal(endpoint({ ...recipe, port: 65536 }), undefined);
});

test('Oracle workbench starts only from a one-use approved configuration and keeps credentials out of DAP configuration', async () => {
  const document = fixture(), commands = new Map(), prompts = [], debugRequests = [], information = [], invoked = [];
  let factory, firstLaunch, editPrompt, terminate, propertyChoice, propertyInput, moveWhileEditing, adapter, approvalDetail, approve = true;
  let recordEvaluation = false, fieldPicker, adapterEvents, recordPickerToken;
  let holdRecordPicker = false, changeFrameDuringEvaluate = false, frameId = 4;
  const outgoing = [], observed = [];
  const decorations = new Map();
  const noop = () => ({ dispose() {} });
  const vscode = {
    EventEmitter: class {
      listeners = new Set();
      event = listener => {
        this.listeners.add(listener);
        return { dispose: () => this.listeners.delete(listener) };
      };
      constructor() { adapterEvents = this; }
      fire(message) { outgoing.push(message); for (const listener of this.listeners) listener(message); }
      dispose() { this.listeners.clear(); }
    },
    CancellationTokenSource: class {
      listeners = new Set();
      token = {
        isCancellationRequested: false,
        onCancellationRequested: listener => {
          this.listeners.add(listener);
          return { dispose: () => this.listeners.delete(listener) };
        }
      };
      cancel() {
        this.token.isCancellationRequested = true;
        for (const listener of this.listeners) listener();
      }
      dispose() { this.listeners.clear(); }
    },
    ThemeColor: class { constructor(id) { this.id = id; } },
    SourceBreakpoint: class {
      constructor(location, enabled, condition, hitCondition, logMessage, mode) {
        Object.assign(this, { location, enabled, condition, hitCondition, logMessage, mode });
      }
    },
    DebugAdapterInlineImplementation: class { constructor(adapter) { this.adapter = adapter; } },
    commands: { async executeCommand(command) { invoked.push(command); }, registerCommand(id, handler) { commands.set(id, handler); return noop(); } },
    workspace: {
      isTrusted: true, getWorkspaceFolder() { return {}; }, onDidSaveTextDocument: noop, onDidChangeTextDocument: noop,
      getConfiguration(section) { return { get() { return section === 'rocketbrain.oracle' ? [recipe] : '/managed/java'; } }; }
    },
    window: {
      activeTextEditor: { document, selection: { active: { line: 2 } },
        setDecorations(decoration, values) { decorations.set(decoration.content, values); } },
      get visibleTextEditors() { return [this.activeTextEditor]; },
      createTextEditorDecorationType(style) { return { content: style.after.contentText.trim(), dispose() {} }; },
      onDidChangeActiveTextEditor: noop, onDidChangeVisibleTextEditors: noop,
      async showInputBox(info) {
        if (info.title.startsWith('Oracle Breakpoint ·')) {
          assert.equal(info.validateInput(propertyInput), undefined);
          if (moveWhileEditing) this.activeTextEditor.selection.active.line++;
          return propertyInput;
        }
        prompts.push(info.title);
        return info.title === 'Evaluate Expression' ? (recordEvaluation ? 'v_state' : '(v_total + 1) * 2') : info.value ?? 'owned-fixture-secret';
      },
      async showQuickPick(choices, options, token) {
        if (options.title === 'Smart Step Into') return choices[1];
        if (options.title === 'v_state · RECORD') {
          fieldPicker = choices;
          if (!holdRecordPicker) return;
          recordPickerToken = token;
          return token && new Promise(resolve => token.onCancellationRequested(resolve));
        }
        editPrompt = options;
        if (propertyChoice) return choices.find(item => item.label === propertyChoice);
        return choices[0];
      },
      async showWarningMessage(_message, options, action) { approvalDetail = options.detail; return approve ? action : undefined; },
      async showInformationMessage(message) { information.push(message); },
      async showErrorMessage(message) { assert.fail(message); }
    },
    debug: {
      breakpoints: [],
      onDidChangeActiveDebugSession: noop,
      onDidChangeActiveStackItem: noop,
      removeBreakpoints(items) { this.breakpoints = this.breakpoints.filter(item => !items.includes(item)); },
      addBreakpoints(items) { this.breakpoints.push(...items); },
      registerDebugAdapterDescriptorFactory(type, runtime) { factory = runtime; assert.equal(type, 'rocketbrain-oracle-probe'); return noop(); },
      onDidTerminateDebugSession(callback) { terminate = callback; return noop(); },
      async startDebugging(_folder, config) {
        firstLaunch = config;
        const session = { configuration: config, id: 'fixture-session', async customRequest(...args) {
          debugRequests.push(args);
          if (args[0] === 'stackTrace') return { stackFrames: [{ id: frameId, source: { path: document.uri.fsPath } }] };
          if (args[0] === 'evaluate') {
            if (changeFrameDuringEvaluate) frameId += 2;
            return recordEvaluation ? { type: 'RECORD', result: 'RECORD', variablesReference: 19 } :
              { result: args[1].context === 'watch' ? '16' : '21' };
          }
          if (args[0] === 'variables') {
            assert.deepEqual(args[1], { variablesReference: 19 });
            return { variables: [{ name: 'AMOUNT', value: '7', type: 'NUMBER' }] };
          }
          if (args[0] === 'rocketbrain/stepTargets') return { suspension: 5, targets: [
            { name: 'FIRST', type: 'FUNCTION', line: 4, column: 15 },
            { name: 'SECOND', type: 'FUNCTION', line: 4, column: 32 }
          ] };
        } };
        if (config.request === 'attach') {
          const mismatched = { ...session, configuration: { ...config, request: 'launch' } };
          assert.throws(() => factory.createDebugAdapterDescriptor(mismatched), /approved Oracle/);
        }
        const descriptor = factory.createDebugAdapterDescriptor(session);
        adapter = descriptor.adapter;
        assert.equal(typeof descriptor.adapter.handleMessage, 'function');
        assert.throws(() => factory.createDebugAdapterDescriptor(session), /approved Oracle/);
        this.activeDebugSession = session;
        return true;
      }
    }
  };
  const version = { id: 'revision', driverClass: 'oracle.jdbc.OracleDriver', libraries: [], sha256: 'a'.repeat(64), jar: '/owned/ojdbc.jar' };
  const jdbc = { list: () => [{ id: 'profile', name: 'Approved Thin', selectedVersion: version.id, versions: [version] }] };
  let startedTarget, startedLaunch;
  const deployed = 'PROCEDURE OWNED_CALL(p_seed IN NUMBER, p_label IN VARCHAR2) IS\nBEGIN\n  NULL;\nEND;\n';
  const deployedHash = createHash('sha256').update(deployed).digest('hex');
  const packageBody = 'PACKAGE BODY OWNED_PACKAGE AS\n  PROCEDURE FIRST_RUN IS BEGIN NULL; END;\nEND;\n';
  const packageHash = createHash('sha256').update(packageBody).digest('hex');
  const specHash = 'b'.repeat(64);
  const createTransport = () => ({
    async openController(origin) {
      assert.equal(origin.owner,'FIXTURE');
      return {
        async inspectCallee(program) {
          observed.push(program);
          if (program.type === 'PACKAGE BODY') return { source: packageBody, sourceHash: packageHash, specHash, debuggable: true };
          return { source:deployed, sourceHash:deployedHash, debuggable:true };
        },
        async rollback() {},
        async close() {}
      };
    }
  });
  const createSession = () => ({
    phase: 'idle',
    async start(routine,args) {
      startedLaunch = {routine,args};
      return {kind:'paused',reason:'reason_interpreter_starting'};
    },
    async startForAttach(routine, args) {
      startedTarget = { routine, args };
      this.phase = 'awaiting-attach';
      const targetFinished = new Promise(resolve => { this.finish = resolve; });
      return { expiresAt: Date.now() + 5000, targetFinished };
    },
    async stop() {
      this.phase = 'closed';
      this.finish?.();
    }
  });
  const workbench = registerOracleProbeWorkbench(vscode, { jdbc, getMode: () => 'datagrip', createSession, createTransport });
  try {
    await commands.get('rocketbrain.oracle.toggleTemporaryBreakpoint')();
    assert.deepEqual(decorations.get('One-shot breakpoint'), [document.lineAt(2).range]);
    await commands.get('rocketbrain.oracle.editBreakpoint')();
    assert.match(editPrompt.title, /Oracle Breakpoint .* Line 3/);
    assert.deepEqual(decorations.get('Disabled one-shot breakpoint'), [document.lineAt(2).range]);
    assert.equal(debugRequests.length, 0);
    assert.equal(await commands.get('rocketbrain.oracle.debugRoutine')(), true);
    assert.deepEqual(prompts, ['Oracle routine arguments', 'Oracle password']);
    assert(!JSON.stringify(firstLaunch).includes('owned-fixture-secret'));
    assert.equal(firstLaunch.type, 'rocketbrain-oracle-probe');
    await commands.get('rocketbrain.oracle.forceStepOver')();
    await commands.get('rocketbrain.oracle.evaluateScalar')();
    vscode.window.activeTextEditor.selection.sample = 'v_total * 3';
    await commands.get('rocketbrain.oracle.quickEvaluateScalar')();
    document.getWordRangeAtPosition = (_cursor, pattern) => ({ sample: '  v_state . amount := 9;'.match(pattern)?.[0] });
    vscode.window.activeTextEditor.selection.isEmpty = true;
    await commands.get('rocketbrain.oracle.quickEvaluateScalar')();
    assert.deepEqual(information, ['(v_total + 1) * 2 = 16', 'v_total * 3 = 21', 'v_state . amount = 21']);
    await commands.get('rocketbrain.oracle.smartStepInto')();
    await commands.get('rocketbrain.oracle.forceStepInto')();
    await commands.get('rocketbrain.oracle.forceRunToCursor')();
    await commands.get('rocketbrain.oracle.runToCursor')();
    await commands.get('rocketbrain.oracle.editBreakpoint')();
    await commands.get('rocketbrain.oracle.toggleTemporaryBreakpoint')();
    assert.deepEqual(decorations.get('One-shot breakpoint'), []);
    assert.deepEqual(decorations.get('Disabled one-shot breakpoint'), []);
    vscode.window.activeTextEditor.document = { ...document };
    vscode.window.showErrorMessage = async message => assert.match(message, /exact deployed Oracle routine source/);
    await commands.get('rocketbrain.oracle.forceRunToCursor')();
    assert.deepEqual(debugRequests, [['rocketbrain/forceStepOver'],
      ['stackTrace', { threadId: 1, startFrame: 0, levels: 1 }], ['evaluate', { expression: '(v_total + 1) * 2', frameId: 4, context: 'watch' }],
      ['stackTrace', { threadId: 1, startFrame: 0, levels: 1 }], ['evaluate', { expression: 'v_total * 3', frameId: 4, context: 'hover' }],
      ['stackTrace', { threadId: 1, startFrame: 0, levels: 1 }], ['evaluate', { expression: 'v_state . amount', frameId: 4, context: 'hover' }],
      ['rocketbrain/stepTargets'],
      ['rocketbrain/smartStepInto', { name: 'SECOND', suspension: 5 }], ['rocketbrain/forceStepInto'], ['rocketbrain/forceRunToCursor',
      { source: { path: document.uri.fsPath }, line: 3 }],
      ['rocketbrain/runToCursor', { source: { path: document.uri.fsPath }, line: 3 }],
      ['rocketbrain/setTemporaryBreakpoint', { source: { path: document.uri.fsPath }, line: 3, enabled: true }],
      ['rocketbrain/setTemporaryBreakpoint', { source: { path: document.uri.fsPath }, line: 3, enabled: false }]]);

    vscode.window.activeTextEditor.document = document;
    recordEvaluation = true;
    await commands.get('rocketbrain.oracle.evaluateScalar')();
    assert.deepEqual(fieldPicker, [{ label: 'AMOUNT', description: '7', detail: 'NUMBER' }]);
    document.getWordRangeAtPosition = (_cursor, pattern) => ({ sample: 'v_state state_t;'.match(pattern)?.[0] });
    vscode.window.activeTextEditor.selection.isEqual = selection => selection === vscode.window.activeTextEditor.selection;
    await commands.get('rocketbrain.oracle.quickEvaluateScalar')();
    assert.equal(invoked.at(-1), 'editor.debug.action.showDebugHover');
    const hoverCount = invoked.filter(command => command === 'editor.debug.action.showDebugHover').length;
    changeFrameDuringEvaluate = true;
    await commands.get('rocketbrain.oracle.quickEvaluateScalar')();
    assert.equal(invoked.filter(command => command === 'editor.debug.action.showDebugHover').length, hoverCount);
    changeFrameDuringEvaluate = false;
    frameId = 4;
    holdRecordPicker = true;
    const pendingPicker = commands.get('rocketbrain.oracle.evaluateScalar')();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(recordPickerToken?.isCancellationRequested, false);
    adapterEvents.fire({ type: 'event', event: 'continued' });
    assert.equal(recordPickerToken.isCancellationRequested, true);
    await pendingPicker;
    holdRecordPicker = false;
    recordEvaluation = false;

    terminate(vscode.debug.activeDebugSession);
    vscode.debug.activeDebugSession = undefined;
    vscode.window.activeTextEditor.document = document;
    vscode.window.showErrorMessage = async message => assert.fail(message);

    const location = { uri: document.uri, range: { start: { line: 2 } } };
    vscode.debug.breakpoints.push(new vscode.SourceBreakpoint(location, true));
    async function edit(label, value) {
      propertyChoice = label;
      propertyInput = value;
      await commands.get('rocketbrain.oracle.editBreakpoint')();
      return vscode.debug.breakpoints[0];
    }
    assert.equal((await edit('Condition', 'v_total > 3')).condition, 'v_total > 3');
    assert.equal((await edit('Pass Count', '2')).hitCondition, '2');
    assert.equal((await edit('Log Message', 'observed={v_total}')).logMessage, 'observed={v_total}');
    let ordinary = await edit('Disable Breakpoint');
    assert.deepEqual([ordinary.enabled, ordinary.condition, ordinary.hitCondition, ordinary.logMessage],
      [false, 'v_total > 3', '2', 'observed={v_total}']);
    moveWhileEditing = true;
    assert.equal(await edit('Condition', ''), ordinary);
    moveWhileEditing = false;
    vscode.window.activeTextEditor.selection.active.line = 2;
    ordinary = await edit('Condition', '');
    assert.equal(ordinary.condition, undefined);
    assert.equal(ordinary.hitCondition, '2');
    propertyChoice = undefined;

    assert.equal(await commands.get('rocketbrain.oracle.startTargetForAttach')(), true);
    assert.equal(firstLaunch.request, 'launch', 'No adapter starts until Attach to Process is selected.');
    assert.equal(startedTarget.routine.name, 'TEST_#');
    assert.deepEqual(startedTarget.args, []);
    assert.equal(await commands.get('rocketbrain.oracle.attachProcess')(), true);
    assert.equal(editPrompt.title, 'Attach to Process');
    assert.equal(firstLaunch.request, 'attach');
    assert(!JSON.stringify(firstLaunch).includes('owned-fixture-secret'));

    terminate(vscode.debug.activeDebugSession);
    vscode.debug.activeDebugSession = undefined;
    const block = { ...document, getText: () => "BEGIN FIXTURE.OWNED_CALL(7, 'two'); END;" };
    vscode.window.activeTextEditor.document = block;
    approve = false;
    assert.equal(await commands.get('rocketbrain.oracle.debugRoutine')(),undefined);
    assert.deepEqual(observed,[]);
    prompts.length = 0;
    approve = true;
    assert.equal(await commands.get('rocketbrain.oracle.debugRoutine')(),true);
    assert.deepEqual(prompts,['Oracle password']);
    const target = { owner:'FIXTURE',name:'OWNED_CALL',type:'PROCEDURE' };
    assert.deepEqual(observed,[target]);
    assert.equal(firstLaunch.request,'launch');
    assert(!JSON.stringify(firstLaunch).includes('OWNED_CALL(7'));
    assert(!JSON.stringify(firstLaunch).includes('owned-fixture-secret'));
    function request(seq,command,args) { adapter.handleMessage({type:'request',seq,command,arguments:args}); }
    request(1,'initialize');
    request(2,'launch');
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(startedLaunch,{routine:{...target,sourceHash:deployedHash},
      args:[{type:'NUMBER',value:'7'},{type:'VARCHAR2',value:'two'}]});
    request(3,'loadedSources');
    request(4,'source',{sourceReference:1});
    assert.deepEqual(outgoing.find(message => message.request_seq===3)?.body?.sources,
      [{name:'OWNED_CALL.sql',sourceReference:1}]);
    assert.equal(outgoing.find(message => message.request_seq===4)?.body?.content,deployed);

    terminate(vscode.debug.activeDebugSession);
    vscode.debug.activeDebugSession = undefined;
    const sequence = [{ entry: 'FIRST_RUN', count: 1 }, { entry: 'SECOND_RUN', count: 1 }];
    vscode.window.activeTextEditor.document = { ...document,
      getText: () => "BEGIN FIXTURE.OWNED_PACKAGE.FIRST_RUN(7); FIXTURE.OWNED_PACKAGE.SECOND_RUN('two'); END;" };
    assert.equal(await commands.get('rocketbrain.oracle.debugRoutine')(), true);
    assert.deepEqual(approvalDetail.split('\n').slice(0, 2), ['FIXTURE.OWNED_PACKAGE.FIRST_RUN', 'FIXTURE.OWNED_PACKAGE.SECOND_RUN']);
    request(5, 'initialize');
    request(6, 'launch');
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(startedLaunch, { routine: { owner: 'FIXTURE', name: 'OWNED_PACKAGE', type: 'PACKAGE BODY',
      entry: 'FIRST_RUN', sourceHash: packageHash, specHash, sequence },
    args: [{ type: 'NUMBER', value: '7' }, { type: 'VARCHAR2', value: 'two' }] });
  } finally { workbench.dispose(); }
});
