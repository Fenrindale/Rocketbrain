'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {createTestResultsStore,nodeId}=require('../src/java/test-results-model');
const {registerTestResultsView,VIEW_ID,html}=require('../src/java/test-results-vscode');

function host() {
  const store=createTestResultsStore(),calls=[],commands=new Map(),errors=[];
  let resolver,receiver,contentProvider,detailState='ready';
  const testing={testResults:store,snapshot:()=>({state:detailState,
    projects:[{id:'fixture',framework:'junit'}],tests:[{id:'test-one',nativeId:'native-one',projectId:'fixture',
      className:'fixture.Example',methodName:'testOne',uri:'file:///fixture/Example.java'}]}),
    run:async options=>{calls.push(options);return {state:'completed'};}};
  const vscode={
    window:{registerWebviewViewProvider:(id,provider)=>{assert.equal(id,VIEW_ID);resolver=provider.resolveWebviewView;return{dispose(){}};},
      showErrorMessage:async value=>errors.push(value),showTextDocument:async(document,options)=>{calls.push({document,options});return document;}},
    commands:{registerCommand:(id,fn)=>{commands.set(id,fn);return{dispose(){commands.delete(id);}};},
      executeCommand:async(id,...args)=>calls.push(args.length?{id,args}:id)},
    workspace:{isTrusted:true,getWorkspaceFolder:uri=>uri.fsPath?.startsWith('/fixture/')?{name:'fixture'}:undefined,
      openTextDocument:async uri=>({uri}),registerTextDocumentContentProvider:(scheme,provider)=>{contentProvider={scheme,provider};return{dispose(){contentProvider=null;}};}},
    Uri:{parse(value){const parsed=new URL(value);return{scheme:parsed.protocol.slice(0,-1),fsPath:decodeURIComponent(parsed.pathname),toString:()=>value};},
      from:parts=>({...parts,authority:'',query:'',fragment:''})},
    Position:class{constructor(line,character){this.line=line;this.character=character;}},
    Range:class{constructor(start,end){this.start=start;this.end=end;}}
  };
  const api=registerTestResultsView(vscode,testing);
  const webview={options:{},html:'',postMessage:async value=>{calls.push(value);},
    onDidReceiveMessage:fn=>{receiver=fn;return{dispose(){}};}};
  resolver({webview});
  return {store,testing,vscode,api,calls,commands,errors,webview,contentProvider:()=>contentProvider,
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
    const shown=h.calls.findLast(call=>call?.document);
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

test('selected failed assertion values open a session-bound read-only diff; Debug runs only the matching discovered test',async()=>{
  const h=host();
  try {
    const id=completed(h.store),target=nodeId('fixture','test-one');
    const node=h.store.getNode(id,target);
    await assert.rejects(h.api.openDiff(id,target),/no expected and actual/);
    node.failure.expected='line one\nexpected';
    node.failure.actual='line one\nactual';
    const {expected,actual}=await h.api.openDiff(id,target);
    assert.equal(h.contentProvider().provider.provideTextDocumentContent(expected),'line one\nexpected');
    assert.equal(h.contentProvider().provider.provideTextDocumentContent(actual),'line one\nactual');
    const diffCall=h.calls.find(call=>call?.id==='vscode.diff');
    assert.ok(diffCall);
    assert.deepEqual(diffCall.args.slice(0,2),[expected,actual]);
    await h.api.rerun(id,'one',target,true);
    assert.deepEqual(h.calls.filter(call=>Array.isArray(call?.includeIds)).at(-1),
      {includeIds:['native-one'],build:false,debug:true});
    await assert.rejects(h.api.rerun(id,'one',nodeId('fixture','missing'),true),/no matching rerunnable tests/);
    await assert.rejects(h.api.openDiff(id,nodeId('fixture','missing')),/no expected and actual/);
    h.testing.snapshot=()=>({state:'ready',projects:[{id:'fixture',framework:'junit'}],tests:[{
      id:'changed',nativeId:'native-one',projectId:'fixture',className:'fixture.Example',
      methodName:'testOne',uri:'file:///fixture/Example.java'}]});
    await assert.rejects(h.api.rerun(id,'one',target,true),/test selection changed/);
    h.vscode.workspace.isTrusted=false;
    assert.throws(()=>h.contentProvider().provider.provideTextDocumentContent(expected),/Trust the workspace/);
  }finally{h.api.dispose();h.store.dispose();}
});

test('Test History, running-test tracking, comparison and context actions are present in the result surface',()=>{
  const markup=html('nonce');
  for(const id of ['test-history','test-history-menu','scroll-running','track-running','debug-test',
    'compare-failure','test-context-menu'])assert.match(markup,new RegExp(`id="${id}"`));
  assert.match(markup,/View assertEquals Difference/);
  assert.match(markup,/Scroll to Running Test/);
});

test('result view actions carry the selected session and test ID through the message bridge',async()=>{
  const h=host();
  try {
    const id=completed(h.store),target=nodeId('fixture','test-one');
    h.store.getNode(id,target).failure.expected='before';
    h.store.getNode(id,target).failure.actual='after';
    h.message({action:'viewDiff',sessionId:id,nodeId:target});
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(h.calls.some(call=>call?.id==='vscode.diff'));
    h.message({action:'debugTest',sessionId:id,nodeId:target});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(h.calls.filter(call=>Array.isArray(call?.includeIds)).at(-1),
      {includeIds:['native-one'],build:false,debug:true});
    h.message({action:'debugTest',sessionId:'other-run',nodeId:target});
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(h.errors.some(error=>/Select a completed Java test run/.test(error)));
  }finally{h.api.dispose();h.store.dispose();}
});
