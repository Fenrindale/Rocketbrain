'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const {createDebugToolModel,MAX_FRAMES,MAX_VARIABLES,MAX_WATCHES} = require('./debug-tool-model');
const {debugToolHtml} = require('./debug-tool-view');

const VIEW_ID = 'rocketbrain.java.debugTool';
const TYPE = 'rocketbrain-java';
const RESUMING = new Set(['continue','next','stepIn','stepOut','stepBack','reverseContinue',
  'restart','restartFrame','goto','terminate','disconnect']);
const WATCHES_KEY = 'rocketbrain.java.debugTool.watches';

function validWatchExpressions(value) {
  if (!Array.isArray(value)) return [];
  const expressions = [];
  for (const item of value) {
    if (typeof item !== 'string' || !item.trim() || item.length > 1024 || item.includes('\0')) continue;
    const expression = item.trim();
    if (!expressions.includes(expression)) expressions.push(expression);
    if (expressions.length >= MAX_WATCHES) break;
  }
  return expressions;
}

function registerJavaDebugTool(vscode, {getMode,output,workspaceState} = {}) {
  const model = createDebugToolModel(), sessions = new Map(), subscriptions = [];
  let savedWatches = validWatchExpressions(workspaceState?.get?.(WATCHES_KEY, []));
  let disposed = false, view, viewSubscriptions;
  const enabled = () => !disposed && vscode.workspace.isTrusted && getMode?.() === 'intellij';
  const active = id => vscode.debug.activeDebugSession?.id === id &&
    vscode.debug.activeDebugSession?.type === TYPE;
  const state = () => ({type:'java-debug-tool-state',...model.snapshot(),
    nativeSessionMatches:active(model.snapshot().selectedId)});
  function publish() {
    if (!view || !enabled()) return;
    void Promise.resolve(view.webview.postMessage(state())).catch(() => {});
  }
  function safeSession(id) {
    const session = sessions.get(id);
    return enabled() && session?.id === id && session.type === TYPE ? session : null;
  }
  function startSession(session) {
    const existing = model.record(session.id);
    model.start(session.id,session.name);
    if (!existing) for (const expression of savedWatches) model.addWatch(session.id,expression);
  }
  async function saveWatches(id) {
    savedWatches = model.record(id)?.watches.map(watch => watch.expression) ?? savedWatches;
    try { await workspaceState?.update?.(WATCHES_KEY,savedWatches); }
    catch (error) { note(id,error); }
  }
  function validMessage(message, requiredPaused = false) {
    const session = safeSession(message?.id);
    if (!session) return null;
    const current = model.record(message.id);
    if (!current || current.generation !== message.generation || current.revision !== message.revision ||
        requiredPaused && current.state !== 'paused') return null;
    return session;
  }
  function note(id, error) {
    if (disposed) return;
    model.fail(id,error?.message || String(error));
    output?.appendLine?.(`Java debug tool: ${error?.message || String(error)}`);
    publish();
  }
  async function evaluateWatch(session, token, watch) {
    if (!token?.frameId || !model.current(token) || !watch) return;
    if (model.record(session.id)?.reason === 'pause') {
      if (model.setWatchResult(token,watch.id,{error:'Watches are unavailable after manual Pause.'})) publish();
      return;
    }
    try {
      const result = await session.customRequest('evaluate',{
        expression:watch.expression,frameId:token.frameId,context:'watch'});
      if (model.setWatchResult(token,watch.id,result)) publish();
    } catch (error) {
      if (model.setWatchResult(token,watch.id,{error:error?.message || 'Watch evaluation failed.'})) publish();
    }
  }
  async function refreshWatches(session, token, watchId) {
    if (!token?.frameId || !model.current(token)) return;
    const watches = model.record(session.id)?.watches.filter(watch => !watchId || watch.id === watchId) ?? [];
    for (const watch of watches) {
      if (!model.current(token)) return;
      await evaluateWatch(session,token,watch);
    }
  }
  async function loadVariables(session, token) {
    if (!model.current(token) || !token.frameId) return;
    try {
      const scopeResult = await session.customRequest('scopes',{frameId:token.frameId});
      if (!model.current(token)) return;
      const scopes = Array.isArray(scopeResult?.scopes) ? scopeResult.scopes.slice(0,16) : [];
      const variables = [];
      for (const scope of scopes) {
        if (!model.current(token)) return;
        if (variables.length >= MAX_VARIABLES) break;
        if (!Number.isSafeInteger(scope?.variablesReference) || scope.variablesReference <= 0) continue;
        const result = await session.customRequest('variables',{
          variablesReference:scope.variablesReference,start:0,count:Math.min(64,MAX_VARIABLES-variables.length)});
        if (!model.current(token)) return;
        for (const variable of Array.isArray(result?.variables) ? result.variables : []) {
          if (variables.length >= MAX_VARIABLES) break;
          variables.push({...variable,scope:scope.name});
        }
      }
      if (model.setVariables(token,scopes,variables)) {
        publish();
        await refreshWatches(session,token);
      }
    } catch (error) { if (model.current(token)) note(session.id,error); }
  }
  async function loadFrames(session, token) {
    if (!model.current(token) || !token.threadId) return;
    try {
      const result = await session.customRequest('stackTrace',{
        threadId:token.threadId,startFrame:0,levels:MAX_FRAMES});
      if (!model.setFrames(token,result?.stackFrames || [])) return;
      publish();
      await loadVariables(session,model.token(session.id));
    } catch (error) { if (model.current(token)) note(session.id,error); }
  }
  async function refreshSession(session) {
    const token = model.token(session.id);
    if (!token || !enabled()) return;
    try {
      const result = await session.customRequest('threads');
      if (!model.setThreads(token,result?.threads || [])) return;
      publish();
      await loadFrames(session,model.token(session.id));
    } catch (error) { if (model.current(token)) note(session.id,error); }
  }
  async function navigateFrame(frame, token) {
    if (!frame?.sourcePath || !Number.isSafeInteger(frame.line) || frame.line < 1) return;
    const absolute = path.resolve(frame.sourcePath);
    if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) return;
    const uri = vscode.Uri.file(absolute);
    if (!vscode.workspace.getWorkspaceFolder(uri)) return;
    const document = await vscode.workspace.openTextDocument(uri);
    if (!model.current(token)) return;
    await vscode.window.showTextDocument(document,{preview:true,selection:new vscode.Range(frame.line-1,0,frame.line-1,0)});
  }
  async function handle(message) {
    if (!enabled() || !message || typeof message.action !== 'string') return;
    if (message.action === 'ready') return publish();
    if (message.action === 'selectSession') {
      if (safeSession(message.id) && model.select(message.id)) {
        publish();
        const session = sessions.get(message.id);
        if (model.token(message.id) && !model.record(message.id).frames.length) await refreshSession(session);
      }
      return;
    }
    if (message.action === 'refresh') {
      const session = safeSession(model.snapshot().selectedId);
      if (session) await refreshSession(session);
      else publish();
      return;
    }
    if (message.action === 'addWatch' || message.action === 'removeWatch') {
      const session = safeSession(message.id);
      if (!session) return;
      const changed = message.action === 'addWatch' ? model.addWatch(session.id,message.expression) :
        model.removeWatch(session.id,message.watchId);
      if (!changed) return;
      publish();
      await saveWatches(session.id);
      if (message.action === 'addWatch') {
        const watch = model.record(session.id)?.watches.at(-1);
        if (watch) await refreshWatches(session,model.token(session.id),watch.id);
      }
      return;
    }
    const pausedAction = ['selectThread','selectFrame','evaluateWatch','continue','stepOver','stepInto','stepOut','evaluate'].includes(message.action);
    const session = validMessage(message,pausedAction);
    if (!session) return;
    if (message.action === 'selectThread') {
      if (model.selectThread(session.id,message.threadId)) {
        publish();
        await loadFrames(session,model.token(session.id));
      }
      return;
    }
    if (message.action === 'selectFrame') {
      if (model.selectFrame(session.id,message.frameId)) {
        publish();
        const token = model.token(session.id);
        await loadVariables(session,token);
        const frame = model.record(session.id).frames.find(row => row.id === message.frameId);
        if (model.current(token)) await navigateFrame(frame,token);
      }
      return;
    }
    if (message.action === 'evaluateWatch') {
      const token = model.token(session.id);
      const watch = model.record(session.id).watches.find(row => row.id === message.watchId);
      await evaluateWatch(session,token,watch);
      return;
    }
    if (!active(session.id)) return;
    const currentState = model.record(session.id)?.state;
    if (message.action === 'pause' && currentState !== 'running') return;
    if (message.action === 'stop' && currentState === 'terminated') return;
    if (message.action === 'stop') {
      await vscode.debug.stopDebugging(session);
      return;
    }
    if (message.action === 'evaluate') {
      await vscode.commands.executeCommand('rocketbrain.java.evaluateExpression');
      return;
    }
    const commands = {continue:'workbench.action.debug.continue',pause:'workbench.action.debug.pause',
      stepOver:'workbench.action.debug.stepOver',stepInto:'workbench.action.debug.stepInto',
      stepOut:'workbench.action.debug.stepOut'};
    if (commands[message.action]) await vscode.commands.executeCommand(commands[message.action]);
  }
  function track(session) {
    if (disposed || !vscode.workspace.isTrusted || session?.type !== TYPE || !session.id ||
        sessions.has(session.id) && sessions.get(session.id) !== session) return;
    sessions.set(session.id,session);
    startSession(session);
    publish();
    return {
      onWillReceiveMessage(message) {
        if (message?.type === 'request' && RESUMING.has(message.command)) {
          model.event(session.id,'continued');
          publish();
        }
      },
      onDidSendMessage(message) {
        if (sessions.get(session.id) !== session) return;
        if (message?.type === 'event') {
          if (model.event(session.id,message.event,message.body)) publish();
          if (message.event === 'stopped') void refreshSession(session);
        } else if (message?.type === 'response') {
          if (['launch','attach'].includes(message.command)) {
            if (message.success && model.record(session.id)?.state === 'starting') model.event(session.id,'continued');
            else note(session.id,'Java debugger launch failed.');
            publish();
          } else if (message.command === 'initialize' && !message.success) {
            note(session.id,'Java debugger initialization failed.');
          }
        }
      },
      onError(error) { note(session.id,error); },
      onExit(code) { model.event(session.id,'terminated'); if (code) note(session.id,`Debugger exited (${code}).`); publish(); }
    };
  }
  const provider = {resolveWebviewView(current) {
    viewSubscriptions?.dispose();
    view = current;
    view.webview.options = {enableScripts:true,localResourceRoots:[]};
    view.webview.html = debugToolHtml(randomBytes(18).toString('base64'));
    const messages = view.webview.onDidReceiveMessage(message => {
      void Promise.resolve(handle(message)).catch(error => note(message?.id,error));
    });
    const visible = view.onDidChangeVisibility?.(() => { if (view.visible) publish(); });
    const dispose = view.onDidDispose?.(() => {
      if (view === current) view = undefined;
      messages.dispose(); visible?.dispose(); dispose?.dispose();
    });
    viewSubscriptions = {dispose() {messages.dispose(); visible?.dispose(); dispose?.dispose();}};
    publish();
    const selected = sessions.get(model.snapshot().selectedId);
    if (selected && model.token(selected.id)) void refreshSession(selected);
  }};
  subscriptions.push(vscode.window.registerWebviewViewProvider(VIEW_ID,provider,{webviewOptions:{retainContextWhenHidden:true}}));
  subscriptions.push(vscode.debug.registerDebugAdapterTrackerFactory(TYPE,{createDebugAdapterTracker:track}));
  subscriptions.push(vscode.debug.onDidStartDebugSession(session => { if (session.type === TYPE) {
    sessions.set(session.id,session); startSession(session); publish();
  }}));
  subscriptions.push(vscode.debug.onDidTerminateDebugSession(session => { if (sessions.get(session.id) === session) {
    model.event(session.id,'terminated'); publish();
  }}));
  if (vscode.debug.onDidChangeActiveDebugSession) subscriptions.push(vscode.debug.onDidChangeActiveDebugSession(publish));
  if (vscode.debug.onDidChangeActiveStackItem) subscriptions.push(vscode.debug.onDidChangeActiveStackItem(publish));
  return {VIEW_ID,model,refresh() {
    publish();
    const selected = sessions.get(model.snapshot().selectedId);
    if (selected && model.token(selected.id)) void refreshSession(selected);
  },dispose() {
    if (disposed) return;
    disposed = true;
    viewSubscriptions?.dispose();
    for (const item of subscriptions) item?.dispose?.();
  }};
}

module.exports = {registerJavaDebugTool,VIEW_ID};
