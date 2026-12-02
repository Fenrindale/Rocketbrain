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
