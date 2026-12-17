'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createTestResultsStore,nodeId,MAX_SESSIONS,MAX_VIEW_NODES,MAX_OUTPUT} =
  require('../src/java/test-results-model');

const project = {id:'one',label:'Example',framework:'junit'};
const suite = {id:'suite',kind:'container',label:'Suite'};
const passing = {id:'pass',kind:'test',parentId:'suite',label:'passes',uri:'file:///work/Example.java',line:4};
const failing = {id:'fail',kind:'test',parentId:'suite',label:'fails',uri:'file:///work/Example.java',line:9};

test('run results keep a session-bound project tree, failure detail, and exact rerun targets', () => {
  const store=createTestResultsStore();
  const id=store.begin({title:'JUnit',projects:[project],tests:[
    {projectId:'one',data:suite,nativeId:'native-suite'},
    {projectId:'one',data:passing,nativeId:'native-pass'},
    {projectId:'one',data:failing,nativeId:'native-fail'}
  ],selectionNativeIds:['native-suite']});
  store.record(id,'one',{type:'started',test:passing},'native-pass');
  store.record(id,'one',{type:'finished',state:'passed',test:passing,durationMs:12},'native-pass');
  store.record(id,'one',{type:'finished',state:'failed',test:failing,durationMs:32,
    error:{message:'expected 7',stack:'at Example:10',expected:'7',actual:'8'}},'native-fail');
  store.appendOutput(id,'failure output');
  store.finish(id,'completed');
  const snapshot=store.detail(id);
  assert.equal(snapshot.nodes.find(node=>node.id===nodeId('one','suite')).status,'failed');
  assert.equal(snapshot.nodes.find(node=>node.id===nodeId('one','@project')).status,'failed');
  assert.deepEqual(store.targets(id,'all'),['native-suite']);
  assert.deepEqual(store.targets(id,'failed'),['native-fail']);
  assert.deepEqual(store.targets(id,'one',nodeId('one','pass')),['native-pass']);
  assert.equal(snapshot.nodes.find(node=>node.id===nodeId('one','fail')).failure.expected,'7');
  assert.equal(snapshot.output,'failure output');
  assert.equal(snapshot.nodes.find(node=>node.id===nodeId('one','@project')).output,'failure output','output of no test belongs to the project');
  assert.equal(store.record(id,'one',{type:'finished',state:'passed',test:failing}),false);
  store.dispose();
});

test('dynamic TestNG invocation and old session cannot be mistaken for a newer run', () => {
  const store=createTestResultsStore();
  const first=store.begin({title:'TestNG',projects:[{...project,framework:'testng'}],tests:[],
    selectionNativeIds:['method']});
  const invocation={id:'method/[invocation:1]',parentId:'method',kind:'test',label:'case(1)'};
  store.record(first,'one',{type:'finished',state:'failed',test:invocation,error:{message:'broken'}},'dynamic-native');
  store.finish(first,'completed');
  const second=store.begin({title:'TestNG',projects:[{...project,framework:'testng'}],tests:[],selectionNativeIds:['method']});
  assert.equal(store.snapshot().selectedSessionId,second);
  assert.deepEqual(store.targets(first,'failed'),['dynamic-native']);
  assert.deepEqual(store.targets(second,'failed'),[]);
  assert.equal(store.getNode(second,nodeId('one',invocation.id)),null);
  store.dispose();
});

test('the last result of a test is the one of the newest run that knows it, and one failed call counts for all', () => {
  const store=createTestResultsStore(), uri='file:///work/Example.java', of=(id,methodName,more)=>({id,kind:'test',label:id,uri,className:'demo.Example',methodName,...more});
  const run=results=>{ const id=store.begin({title:'run',projects:[project],tests:[]}); for (const [test,state] of results) store.record(id,'one',{type:'finished',state,test},test.id); store.finish(id,'completed'); };
  run([[of('a','adds'),'failed'],[of('b','takes'),'passed'],[of('c','other',{uri:'file:///work/Other.java'}),'passed']]);
  run([[of('a1','adds'),'passed'],[of('m1','many'),'passed'],[of('m2','many'),'failed'],[of('m3','many'),'passed']]);
  const found=Object.fromEntries(store.outcomes(value=>value===uri).map(item=>[item.className+'.'+item.methodName,item.status]));
  assert.deepEqual(found,{'demo.Example.adds':'passed','demo.Example.many':'failed','demo.Example.takes':'passed'});
  store.dispose();
});

test('running-test focus follows the latest active test, survives parallel completion, and stops on finish',()=>{
  const store=createTestResultsStore();
  try {
    const id=store.begin({title:'parallel',projects:[project],tests:[
      {projectId:'one',data:passing,nativeId:'native-pass'},
      {projectId:'one',data:failing,nativeId:'native-fail'}]});
    store.record(id,'one',{type:'started',test:passing},'native-pass');
    assert.equal(store.detail(id).runningNodeId,nodeId('one','pass'));
    store.record(id,'one',{type:'started',test:failing},'native-fail');
    assert.equal(store.detail(id).runningNodeId,nodeId('one','fail'));
    store.record(id,'one',{type:'finished',state:'passed',test:failing},'native-fail');
    assert.equal(store.detail(id).runningNodeId,nodeId('one','pass'));
    store.record(id,'one',{type:'finished',state:'passed',test:passing},'native-pass');
    assert.equal(store.detail(id).runningNodeId,null);
    store.finish(id,'completed');
    assert.equal(store.detail(id).runningNodeId,null);
  }finally{store.dispose();}
});

test('console, sessions, and rendered nodes stay bounded', () => {
  const store=createTestResultsStore();
  let latest;
  for(let index=0;index<MAX_SESSIONS+2;index++)latest=store.begin({title:'Run '+index,projects:[project],
    tests:index===MAX_SESSIONS+1?Array.from({length:MAX_VIEW_NODES+2},(_,i)=>({
      projectId:'one',data:{id:'test-'+i,kind:'test',label:'test '+i},nativeId:'test-'+i})):[]});
  assert.equal(store.snapshot().sessions.length,MAX_SESSIONS);
  store.appendOutput(latest,'x'.repeat(MAX_OUTPUT+10));
  assert.equal(store.detail(latest).output.length,MAX_OUTPUT);
  assert.equal(store.detail(latest).nodes.length,MAX_VIEW_NODES);
  assert.ok(store.detail(latest).omittedNodes>0);
  store.dispose();
});

test('a run keeps the configuration that started it and whether it was debugged, and is named as IntelliJ IDEA names it', () => {
  const {runName}=require('../src/java/test-results-model');
  const store=createTestResultsStore();
  const id=store.begin({title:'CalcTest',projects:[project],owner:'config-7',debug:true});
  assert.deepEqual([store.detail(id).owner,store.detail(id).debug],['config-7',true]);
  assert.deepEqual(store.snapshot().sessions.map(item=>[item.owner,item.debug]),[['config-7',true]]);
  assert.deepEqual([store.detail(store.begin({title:'plain',projects:[project]})).owner,store.detail(store.snapshot().selectedSessionId).debug],[null,false]);
  assert.equal(runName([{kind:'test',className:'demo.CalcTest',methodName:'addsTwoNumbers'}]),'CalcTest.addsTwoNumbers');
  assert.equal(runName([{kind:'suite',className:'demo.CalcTest',label:'CalcTest'}]),'CalcTest');
  assert.equal(runName([{kind:'suite',label:'demo'}],'ps-tests'),'demo in ps-tests');
  assert.equal(runName([{kind:'test'},{kind:'test'}]),undefined);
  store.dispose();
});

test('a failure without values takes them from the JUnit message, a test without a time gets one, and an ignored test keeps its reason', () => {
  const store=createTestResultsStore();
  const id=store.begin({title:'Example',projects:[project],tests:[{projectId:'one',data:suite,nativeId:'native-suite'},
    {projectId:'one',data:passing,nativeId:'native-pass'},{projectId:'one',data:failing,nativeId:'native-fail'}]});
  store.record(id,'one',{type:'started',test:failing},'native-fail');
  store.record(id,'one',{type:'finished',state:'failed',test:failing,error:{message:'expected:<8> but was:<12>',expected:'',actual:''}},'native-fail');
  store.record(id,'one',{type:'skipped',test:passing,reason:'not ready'},'native-pass');
  store.finish(id,'completed');
  const nodes=store.detail(id).nodes, fail=nodes.find(node=>node.id===nodeId('one','fail')), pass=nodes.find(node=>node.id===nodeId('one','pass'));
  assert.deepEqual([fail.failure.expected,fail.failure.actual,Number.isFinite(fail.durationMs),pass.reason],['8','12',true,'not ready']);
  const second=store.begin({title:'Example',projects:[project]});
  store.record(second,'one',{type:'finished',state:'failed',test:failing,error:{message:'values differ ==> expected: <one> but was: <two>'}},'native-fail');
  store.record(second,'one',{type:'finished',state:'failed',test:passing,error:{message:'boom'}},'native-pass');
  const again=store.detail(second).nodes;
  assert.deepEqual(again.filter(node=>node.failure).map(node=>[node.failure.expected,node.failure.actual,node.durationMs]),[['one','two',null],[null,null,null]]);
  store.dispose();
});
