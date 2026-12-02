'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {costMetric,flameSegments,planDiagramHtml} = require('../src/db/explain-plan-graphics');

test('cost graph uses reported total/startup metrics without making up missing values', () => {
  const nodes = [
    {id:'root',parentId:null,depth:0,name:'Query block',costs:[
      {key:'query_cost',label:'Query cost',value:'10.0'},
      {key:'estimated_first_row_cost',label:'First row cost',value:'2.5'}]},
    {id:'child',parentId:'root',depth:1,name:'Table access',costs:[{key:'cost',label:'Cost',value:'4.0'}]}
  ];
  assert.equal(costMetric(nodes[0],'total').raw,'10.0');
  assert.equal(costMetric(nodes[0],'startup').raw,'2.5');
  const total = flameSegments(nodes,'total');
  assert.equal(total.segments.length,2);
  assert.equal(total.segments[0].width,1);
  assert.equal(total.segments[1].width,0.4);
  const startup = flameSegments(nodes,'startup');
  assert.equal(startup.segments.length,1);
  assert.equal(startup.segments[0].value,'2.5');
  assert.equal(flameSegments([{id:'root',depth:0,costs:[{key:'cost',value:'1'}]}],'startup').hasMetric,false);
  assert.equal(flameSegments([{id:'root',depth:0,costs:[{key:'cost',value:'1e999'}]}],'total').segments.length,0);
});

test('diagram preserves parent edges and escapes original operator text', () => {
  const html = planDiagramHtml({clientLabel:'<script>alert(1)</script>',nodes:[
    {id:'root',depth:0,name:'Root'},
    {id:'child',parentId:'root',depth:1,name:'<img src=x onerror=alert(1)>',costs:[{label:'Cost',value:'2'}]}
  ]},'safeNonce');
  assert.match(html,/Query plan operator diagram/);
  assert.match(html,/<path d="M/);
  assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html,/<script>|<img src=x/);
  assert.match(html,/style-src 'nonce-safeNonce'/);
});

test('flame graph bounds inputs and validates the metric mode', () => {
  assert.throws(() => flameSegments([], 'time'), /Total Cost or Startup Cost/);
  assert.throws(() => flameSegments(Array.from({length:401},(_,i)=>({id:String(i)})),'total'), /bounded query plan/);
});
