'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createDebugToolModel} = require('../src/java/debug-tool-model');
const {registerJavaDebugTool} = require('../src/java/debug-tool-vscode');
const {debugToolHtml} = require('../src/java/debug-tool-view');

const disposable = () => ({dispose(){}});
const tick = () => new Promise(resolve => setImmediate(resolve));
function harness(request,{workspaceState}={}) {
  let provider, trackerFactory, receiver;
  const posted = [];
  const session = {id:'session-one',type:'rocketbrain-java',name:'Application',
    async customRequest(command,args) {return request(command,args);}};
  const vscode = {
    workspace:{isTrusted:true,getWorkspaceFolder:()=>({}),openTextDocument:async uri=>({uri})},
    Uri:{file:fsPath=>({fsPath})},Range:class Range {},
    window:{registerWebviewViewProvider(_id,value){provider=value;return disposable();},
      showTextDocument:async()=>{}},
    commands:{executeCommand:async()=>{}},
    debug:{activeDebugSession:session,
      registerDebugAdapterTrackerFactory(_type,value){trackerFactory=value;return disposable();},
      onDidStartDebugSession:()=>disposable(),onDidTerminateDebugSession:()=>disposable(),
      onDidChangeActiveDebugSession:()=>disposable(),onDidChangeActiveStackItem:()=>disposable(),
      stopDebugging:async()=>{}}
  };
  const controller = registerJavaDebugTool(vscode,{getMode:()=> 'intellij',workspaceState});
  const view = {visible:true,webview:{options:{},html:'',postMessage:async value=>posted.push(value),
    onDidReceiveMessage(fn){receiver=fn;return disposable();}},
    onDidChangeVisibility:()=>disposable(),onDidDispose:()=>disposable()};
  provider.resolveWebviewView(view);
  const tracker = trackerFactory.createDebugAdapterTracker(session);
  return {controller,session,tracker,posted,receive:value=>receiver(value),vscode};
}

test('paused snapshot binds thread, frame and variables to one stop generation', () => {
  const model=createDebugToolModel();
  model.start('s','Service');
  model.event('s','stopped',{threadId:5,reason:'breakpoint'});
  const first=model.token('s');
  assert.equal(model.setThreads(first,[{id:5,name:'main'}]),true);
  assert.equal(model.setFrames(model.token('s'),[{id:7,name:'Demo.run',line:12}]),true);
  const frame=model.token('s');
  assert.equal(model.setVariables(frame,[{name:'Locals',variablesReference:3}],[{
    scope:'Locals',name:'value',value:'42',type:'int'
  }]),true);
  assert.equal(model.snapshot().sessions[0].variables[0].value,'42');
  model.event('s','continued');
  assert.equal(model.setVariables(frame,[],[{name:'stale',value:'1'}]),false);
  assert.equal(model.snapshot().sessions[0].variables.length,0);
});

test('thread and frame selection invalidates outstanding requests; watch IDs never repeat', () => {
  const model=createDebugToolModel();
  model.start('s','Service');model.event('s','stopped',{threadId:1});
  model.setThreads(model.token('s'),[{id:1,name:'one'},{id:2,name:'two'}]);
  const before=model.token('s');
  assert.equal(model.selectThread('s',2),true);
  assert.equal(model.setFrames(before,[{id:100,name:'wrong'}]),false);
  model.setFrames(model.token('s'),[{id:200,name:'correct'},{id:201,name:'next'}]);
  const previous=model.token('s');
  assert.equal(model.selectFrame('s',201),true);
  assert.equal(model.setVariables(previous,[],[{name:'wrong'}]),false);
  assert.equal(model.addWatch('s','a + b'),true);
  const first=model.snapshot().sessions[0].watches[0].id;
  model.removeWatch('s',first);model.addWatch('s','c + d');
  assert.notEqual(model.snapshot().sessions[0].watches[0].id,first);
});

test('debug output is bounded and preserves the newest console content', () => {
  const model=createDebugToolModel();
  model.start('s','Service');
  model.event('s','output',{category:'stdout',output:'a'.repeat(70000)+'end'});
  const text=model.snapshot().sessions[0].output;
  assert.ok(text.startsWith('[Earlier output omitted]'));
  assert.ok(text.endsWith('end'));
  assert.ok(text.length < 66000);
});

test('DAP stopped event loads actual thread, stack and local values into Debug view', async () => {
  const calls=[];
  const h=harness(async (command,args) => {
    calls.push([command,args]);
    if(command==='threads')return {threads:[{id:4,name:'main'}]};
    if(command==='stackTrace')return {stackFrames:[{id:8,name:'Demo.work',line:27}]};
    if(command==='scopes')return {scopes:[{name:'Locals',variablesReference:9}]};
    if(command==='variables')return {variables:[{name:'answer',value:'42',type:'int'}]};
    throw Error(command);
  });
  h.tracker.onDidSendMessage({type:'event',event:'stopped',body:{threadId:4,reason:'breakpoint'}});
  await tick();await tick();
  const state=h.posted.at(-1);
  assert.equal(state.sessions[0].state,'paused');
  assert.equal(state.sessions[0].frames[0].name,'Demo.work');
  assert.equal(state.sessions[0].variables[0].value,'42');
  assert.deepEqual(calls.map(row=>row[0]),['threads','stackTrace','scopes','variables']);
  h.controller.dispose();
});

test('late DAP replies cannot restore stale values after resume', async () => {
  let finish;
  const h=harness(async command => command==='threads' ? await new Promise(resolve=>{finish=resolve;}) :
    (()=>{throw Error('stale stack query');})());
  h.tracker.onDidSendMessage({type:'event',event:'stopped',body:{threadId:4}});
  await tick();
  h.tracker.onWillReceiveMessage({type:'request',command:'continue'});
  finish({threads:[{id:4,name:'main'}]});
  await tick();
  assert.equal(h.controller.model.snapshot().sessions[0].state,'running');
  assert.equal(h.controller.model.snapshot().sessions[0].frames.length,0);
  h.controller.dispose();
});

test('watch evaluates on the paused frame and survives a debugger restart', async () => {
  const calls=[], saved=new Map();
  const workspaceState={get:(key,fallback)=>saved.get(key) ?? fallback,
    update:async(key,value)=>{saved.set(key,structuredClone(value));}};
  const h=harness(async (command,args) => {
    calls.push([command,args]);
    if(command==='threads')return {threads:[{id:4,name:'main'}]};
    if(command==='stackTrace')return {stackFrames:[{id:8,name:'Demo.work'}]};
    if(command==='scopes')return {scopes:[]};
    if(command==='evaluate')return {result:'43',type:'int'};
    throw Error(command);
  },{workspaceState});
  h.tracker.onDidSendMessage({type:'event',event:'stopped',body:{threadId:4,reason:'breakpoint'}});
  await tick();await tick();
  h.receive({action:'addWatch',id:'session-one',expression:'answer + 1'});
  await tick();await tick();
  assert.deepEqual(saved.get('rocketbrain.java.debugTool.watches'),['answer + 1']);
  assert.equal(calls.filter(([command])=>command==='evaluate').length,1);
  assert.deepEqual(calls.find(([command])=>command==='evaluate')[1],
    {expression:'answer + 1',frameId:8,context:'watch'});
  assert.equal(h.controller.model.snapshot().sessions[0].watches[0].result.value,'43');
  const current=h.controller.model.snapshot().sessions[0];
  h.receive({action:'evaluateWatch',id:'session-one',generation:current.generation,
    revision:current.revision,watchId:current.watches[0].id});
  await tick();
  assert.equal(calls.filter(([command])=>command==='evaluate').length,2);
  h.tracker.onWillReceiveMessage({type:'request',command:'continue'});
  h.tracker.onDidSendMessage({type:'event',event:'stopped',body:{threadId:4,reason:'step'}});
  await tick();await tick();
  assert.equal(calls.filter(([command])=>command==='evaluate').length,3);
  assert.equal(h.controller.model.snapshot().sessions[0].watches[0].result.value,'43');
  h.controller.dispose();

  const again=harness(async (command,args)=>{
    if(command==='threads')return {threads:[{id:4,name:'main'}]};
    if(command==='stackTrace')return {stackFrames:[{id:18,name:'Demo.work'}]};
    if(command==='scopes')return {scopes:[]};
    if(command==='evaluate')return {result:String(args.frameId),type:'int'};
    throw Error(command);
  },{workspaceState});
  again.tracker.onDidSendMessage({type:'event',event:'stopped',body:{threadId:4,reason:'breakpoint'}});
  await tick();await tick();
  assert.deepEqual(again.controller.model.snapshot().sessions[0].watches.map(row=>row.expression),['answer + 1']);
  assert.equal(again.controller.model.snapshot().sessions[0].watches[0].result.value,'18');
  again.controller.dispose();
});

test('manual Pause leaves watches unavailable and does not invoke user code',async()=>{
  const calls=[],workspaceState={get:()=>['counter++'],update:async()=>{}};
  const h=harness(async(command)=>{
    calls.push(command);
    if(command==='threads')return {threads:[{id:4,name:'main'}]};
    if(command==='stackTrace')return {stackFrames:[{id:8,name:'Demo.work'}]};
    if(command==='scopes')return {scopes:[]};
    throw Error(command);
  },{workspaceState});
  h.tracker.onDidSendMessage({type:'event',event:'stopped',body:{threadId:4,reason:'pause'}});
  await tick();await tick();
  assert.equal(calls.includes('evaluate'),false);
  assert.match(h.controller.model.snapshot().sessions[0].watches[0].result.error,/manual Pause/);
  h.controller.dispose();
});

test('watch DAP error is visible and removing it clears saved project watches',async()=>{
  const saved=new Map(),workspaceState={get:(key,fallback)=>saved.get(key) ?? fallback,
    update:async(key,value)=>saved.set(key,structuredClone(value))};
  const h=harness(async(command)=>{
    if(command==='threads')return {threads:[{id:4,name:'main'}]};
    if(command==='stackTrace')return {stackFrames:[{id:8,name:'Demo.work'}]};
    if(command==='scopes')return {scopes:[]};
    if(command==='evaluate')throw Error('Cannot resolve name in this frame.');
    throw Error(command);
  },{workspaceState});
  h.tracker.onDidSendMessage({type:'event',event:'stopped',body:{threadId:4,reason:'breakpoint'}});
  await tick();await tick();
  h.receive({action:'addWatch',id:'session-one',expression:'missingName'});
  await tick();await tick();
  const watch=h.controller.model.snapshot().sessions[0].watches[0];
  assert.match(watch.result.error,/Cannot resolve name/);
  h.receive({action:'removeWatch',id:'session-one',watchId:watch.id});
  await tick();await tick();
  assert.deepEqual(saved.get('rocketbrain.java.debugTool.watches'),[]);
  assert.equal(h.controller.model.snapshot().sessions[0].watches.length,0);
  h.controller.dispose();
});

test('late watch result from an earlier frame cannot replace the selected frame result',async()=>{
  const pending=[];
  const h=harness(async(command,args)=>{
    if(command==='threads')return {threads:[{id:4,name:'main'}]};
    if(command==='stackTrace')return {stackFrames:[{id:8,name:'first'},{id:9,name:'second'}]};
    if(command==='scopes')return {scopes:[]};
    if(command==='evaluate')return await new Promise(resolve=>pending.push({frameId:args.frameId,resolve}));
    throw Error(command);
  },{workspaceState:{get:()=>['value'],update:async()=>{}}});
  h.tracker.onDidSendMessage({type:'event',event:'stopped',body:{threadId:4,reason:'breakpoint'}});
  await tick();await tick();
  assert.equal(pending[0].frameId,8);
  const first=h.controller.model.snapshot().sessions[0];
  h.receive({action:'selectFrame',id:first.id,generation:first.generation,revision:first.revision,frameId:9});
  await tick();await tick();
  assert.equal(pending[1].frameId,9);
  pending[1].resolve({result:'new frame',type:'String'});
  await tick();
  pending[0].resolve({result:'old frame',type:'String'});
  await tick();
  assert.equal(h.controller.model.snapshot().sessions[0].watches[0].result.value,'new frame');
  h.controller.dispose();
});

test('debug controls reject stale messages and delegate only active-session stepping', async () => {
  const commands=[];
  const h=harness(async command => command==='threads' ? {threads:[{id:4,name:'main'}]} :
    command==='stackTrace' ? {stackFrames:[{id:8,name:'Demo.work'}]} : {scopes:[]});
  h.vscode.commands.executeCommand=async name=>commands.push(name);
  h.tracker.onDidSendMessage({type:'response',command:'launch',success:true});
  assert.equal(h.controller.model.snapshot().sessions[0].state,'running');
  h.tracker.onDidSendMessage({type:'event',event:'stopped',body:{threadId:4}});
  await tick();await tick();
  const current=h.controller.model.snapshot().sessions[0];
  h.receive({action:'stepOver',id:current.id,generation:current.generation-1,revision:current.revision});
  await tick();
  assert.deepEqual(commands,[]);
  h.receive({action:'stepOver',id:current.id,generation:current.generation,revision:current.revision});
  await tick();
  assert.deepEqual(commands,['workbench.action.debug.stepOver']);
  h.controller.dispose();
});

test('Debug view declares panes with a strict script/style CSP', () => {
  const html=debugToolHtml('nonce123');
  for(const id of ['debug-sessions','debug-frames','debug-variables','debug-watches','debug-console',
    'debug-threads','debug-memory'])assert.ok(html.includes(`id="${id}"`),id);
  assert.match(html,/default-src 'none'; style-src 'nonce-nonce123'; script-src 'nonce-nonce123'/);
});
