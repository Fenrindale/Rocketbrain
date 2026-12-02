'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {html}=require('../src/java/test-results-vscode');

class Element {
  constructor(id='') {
    this.id=id;this.children=[];this.listeners=new Map();this.dataset={};this.style={};
    this.classList={toggle:(name,on)=>{
      const classes=new Set(this.className?.split(/\s+/).filter(Boolean));
      if(on===undefined)on=!classes.has(name);
      if(on)classes.add(name);else classes.delete(name);
      this.className=[...classes].join(' ');
    }};
    this.hidden=false;this.disabled=false;this.checked=true;this.value='order';this.textContent='';
  }
  addEventListener(type,listener){this.listeners.set(type,listener);}
  dispatch(type,extra={}){
    this.listeners.get(type)?.({target:this,preventDefault(){},stopPropagation(){},...extra});
  }
  replaceChildren(...children){this.children=children;}
  append(child){this.children.push(child);}
  querySelectorAll(selector){
    if(selector==='.test-row')return this.children.filter(child=>child.className?.includes('test-row'));
    return [];
  }
  querySelector(selector){
    if(selector==='.test-row.selected')return this.querySelectorAll('.test-row').find(child=>child.className?.split(/\s+/).includes('selected'));
    const action=/^\[data-action="(debug|diff)"\]$/.exec(selector)?.[1];
    return action?this.children.find(child=>child.dataset.action===action):null;
  }
  setAttribute(){}
  scrollIntoView(){this.scrolled=true;}
}

function client() {
  const ids=['test-history','test-history-menu','test-context-menu','test-tree','test-console',
    'test-failure','test-summary','show-passed','show-ignored','test-sort','suites-first',
    'rerun-all','rerun-failed','debug-test','compare-failure','go-to-test','scroll-running','track-running'];
  const elements=new Map(ids.map(id=>[id,new Element(id)]));
  const context=elements.get('test-context-menu');
  for(const action of ['debug','diff']){const button=new Element();button.dataset.action=action;context.append(button);}
  const messages=[],windowListeners=new Map();
  const document={getElementById:id=>elements.get(id),createElement:()=>new Element(),addEventListener(){}};
  const window={innerWidth:1200,innerHeight:800,addEventListener:(type,listener)=>windowListeners.set(type,listener)};
  const script=html('nonce').match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
  vm.runInNewContext(script,{document,window,acquireVsCodeApi:()=>({postMessage:value=>messages.push(JSON.parse(JSON.stringify(value)))})});
  return {elements,messages,receive:data=>windowListeners.get('message')({data})};
}

test('test result UI follows an active test, holds manual choice, and sends exact selected result actions',()=>{
  const h=client();
  assert.deepEqual(h.messages[0],{action:'ready'});
  const running={type:'rocketbrain-java-test-results',sessions:[
    {id:'current',title:'JUnit current',state:'running',startedAt:1000},
    {id:'past',title:'JUnit past',state:'completed',startedAt:500}],detail:{
    id:'current',title:'JUnit current',state:'running',runningNodeId:'second',selectionNativeIds:['native-first'],
    output:'run output',nodes:[
      {id:'first',kind:'test',label:'first',status:'passed',order:1,nativeId:'native-first'},
      {id:'second',kind:'test',label:'second',status:'running',order:2,nativeId:'native-second'}]}};
  h.receive(running);
  const tree=h.elements.get('test-tree');
  assert.equal(tree.querySelector('.test-row.selected').dataset.nodeId,'second');
  assert.equal(tree.querySelector('.test-row.selected').scrolled,true);
  tree.children[0].dispatch('click');
  assert.equal(tree.querySelector('.test-row.selected').dataset.nodeId,'first');
  h.receive({...running,detail:{...running.detail,output:'more output'}});
  assert.equal(tree.querySelector('.test-row.selected').dataset.nodeId,'first');
  h.elements.get('scroll-running').dispatch('click');
  assert.equal(tree.querySelector('.test-row.selected').dataset.nodeId,'second');
  h.receive({...running,detail:{...running.detail,runningNodeId:'first',nodes:[
    {...running.detail.nodes[0],status:'running'},
    {...running.detail.nodes[1],status:'passed'}]}});
  assert.equal(tree.querySelector('.test-row.selected').dataset.nodeId,'first');
  h.receive({...running,detail:{...running.detail,state:'completed',runningNodeId:null,nodes:[
    running.detail.nodes[0],{...running.detail.nodes[1],status:'failed',failure:{
      message:'different',expected:'before',actual:'after',stack:''}}]}});
  h.elements.get('compare-failure').dispatch('click');
  h.elements.get('debug-test').dispatch('click');
  assert.deepEqual(h.messages.slice(-2),[
    {action:'viewDiff',sessionId:'current',nodeId:'second'},
    {action:'debugTest',sessionId:'current',nodeId:'second'}]);
  h.elements.get('test-history').dispatch('click');
  assert.equal(h.elements.get('test-history-menu').hidden,false);
  h.elements.get('test-history-menu').children[1].dispatch('click');
  assert.deepEqual(h.messages.at(-1),{action:'selectSession',sessionId:'past'});
  tree.children[1].dispatch('contextmenu',{clientX:200,clientY:100});
  assert.equal(h.elements.get('test-context-menu').hidden,false);
  h.elements.get('test-context-menu').dispatch('click',{
    target:h.elements.get('test-context-menu').querySelector('[data-action="diff"]')});
  assert.deepEqual(h.messages.at(-1),{action:'viewDiff',sessionId:'current',nodeId:'second'});
});

test('disabled Track Running Test leaves the initial tree choice alone while manual scroll still works',()=>{
  const h=client();
  h.elements.get('track-running').checked=false;
  h.receive({type:'rocketbrain-java-test-results',sessions:[{id:'run',title:'Run',state:'running',startedAt:1000}],
    detail:{id:'run',title:'Run',state:'running',runningNodeId:'two',selectionNativeIds:[],nodes:[
      {id:'one',kind:'test',label:'one',status:'passed',order:0},
      {id:'two',kind:'test',label:'two',status:'running',order:1}]}});
  assert.equal(h.elements.get('test-tree').querySelector('.test-row.selected').dataset.nodeId,'one');
  h.elements.get('scroll-running').dispatch('click');
  assert.equal(h.elements.get('test-tree').querySelector('.test-row.selected').dataset.nodeId,'two');
});
