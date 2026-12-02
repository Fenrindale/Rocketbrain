'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {createTestResultsStore,nodeId}=require('../src/java/test-results-model');
const {registerTestResultsView,VIEW_ID,html}=require('../src/java/test-results-vscode');

function host() {
  const store=createTestResultsStore(),calls=[],commands=new Map(),errors=[];
  let resolver,receiver,detailState='ready';
  const testing={testResults:store,snapshot:()=>({state:detailState,
    projects:[{id:'fixture',framework:'junit'}],tests:[{id:'test-one',nativeId:'native-one',projectId:'fixture',
      className:'fixture.Example',methodName:'testOne',uri:'file:///fixture/Example.java'}]}),
    run:async options=>{calls.push(options);return {state:'completed'};}};
  const vscode={
    window:{registerWebviewViewProvider:(id,provider)=>{assert.equal(id,VIEW_ID);resolver=provider.resolveWebviewView;return{dispose(){}};},
      showErrorMessage:async value=>errors.push(value),showTextDocument:async(document,options)=>{calls.push({document,options});return document;}},
    commands:{registerCommand:(id,fn)=>{commands.set(id,fn);return{dispose(){commands.delete(id);}};},
      executeCommand:async id=>calls.push(id)},
    workspace:{isTrusted:true,getWorkspaceFolder:uri=>uri.fsPath?.startsWith('/fixture/')?{name:'fixture'}:undefined,
      openTextDocument:async uri=>({uri})},
    Uri:{parse(value){const parsed=new URL(value);return{scheme:parsed.protocol.slice(0,-1),fsPath:decodeURIComponent(parsed.pathname),toString:()=>value};}},
    Position:class{constructor(line,character){this.line=line;this.character=character;}},
    Range:class{constructor(start,end){this.start=start;this.end=end;}}
  };
  const api=registerTestResultsView(vscode,testing);
  const webview={options:{},html:'',postMessage:async value=>{calls.push(value);},
    onDidReceiveMessage:fn=>{receiver=fn;return{dispose(){}};}};
  resolver({webview});
  return {store,testing,vscode,api,calls,commands,errors,webview,
    message:value=>receiver(value),setState:value=>{detailState=value;}};
}

function completed(store) {
  const data={id:'test-one',kind:'test',label:'testOne',className:'fixture.Example',methodName:'testOne',
    uri:'file:///fixture/Example.java',line:5};
  const id=store.begin({title:'JUnit Example',projects:[{id:'fixture',label:'Example',framework:'junit'}],
    tests:[{projectId:'fixture',data,nativeId:'native-one'}],selectionNativeIds:['native-one']});
  store.record(id,'fixture',{type:'finished',state:'failed',test:data,error:{message:'assertion failed',
    frames:[{uri:'file:///fixture/Example.java',line:8}]}},'native-one');
  store.finish(id,'completed');
  return id;
}

test('test result view registers a split tree and console, binds reruns to the selected run',async()=>{
  const h=host();
  try {
    const id=completed(h.store);
    h.api.publish();
    assert.match(h.webview.html,/grid-template-columns:minmax\(200px,36%\)/);
    assert.match(h.webview.html,/Rerun Failed/);
    assert.equal(h.calls.at(-1).detail.id,id);
    await h.api.rerun(id,'failed');
    assert.deepEqual(h.calls.filter(call=>Array.isArray(call?.includeIds)).at(-1),{includeIds:['native-one'],build:false});
    await h.api.rerun(id,'all');
    assert.deepEqual(h.calls.filter(call=>Array.isArray(call?.includeIds)).at(-1),{includeIds:['native-one'],build:false});
    await assert.rejects(h.api.rerun('wrong','failed'),/completed Java test run/);
    h.setState('stale');
    await assert.rejects(h.api.rerun(id,'failed'),/Refresh Java test discovery/);
  }finally{h.api.dispose();h.store.dispose();}
});

test('F4 navigation prefers a workspace failure frame and rejects stale or foreign locations',async()=>{
  const h=host();
  try {
    const id=completed(h.store),target=nodeId('fixture','test-one');
    await h.api.navigate(id,target);
    const shown=h.calls.at(-1);
    assert.equal(shown.options.selection.start.line,8);
    assert.equal(shown.document.uri.fsPath,'/fixture/Example.java');
    await assert.rejects(h.api.navigate('wrong',target),/no longer available/);
    const outside=h.store.begin({title:'foreign',projects:[{id:'fixture',label:'Example'}],tests:[{
      projectId:'fixture',data:{id:'outside',kind:'test',uri:'file:///outside/Other.java'},nativeId:'other'}]});
    h.store.finish(outside,'completed');
    await assert.rejects(h.api.navigate(outside,nodeId('fixture','outside')),/no source location/);
  }finally{h.api.dispose();h.store.dispose();}
});

test('webview messages switch only to known sessions and show command opens the registered view',async()=>{
  const h=host();
  try {
    const id=completed(h.store);
    h.message({action:'selectSession',sessionId:'not-a-session'});
    h.api.publish();
    assert.equal(h.calls.at(-1).detail.id,id);
    await h.commands.get('rocketbrain.java.testing.showResults')();
    assert.equal(h.calls.at(-1),VIEW_ID+'.focus');
    assert.match(html('nonce'),/Content-Security-Policy/);
  }finally{h.api.dispose();h.store.dispose();}
});
