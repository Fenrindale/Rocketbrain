'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const {templates,resolveTemplate}=require('../src/db/sql-templates');
const {sqlQuickFixes}=require('../src/db/sql-quick-fixes');

test('SQL templates replace context with quoted snippet literals and preserve editable placeholders',()=>{
  const snapshot={database:'db',coverage:{tables:'loaded',columns:'loaded'},tables:[
    {name:'cost$test',columns:[{name:'key`field',primaryKey:true},{name:'amount$usd'}]}
  ]};
  const keyed=templates().find(item=>item.prefix==='rb-key');
  assert.equal(resolveTemplate(keyed,snapshot,'cost$test'),
    'SELECT `key``field`, `amount\\$usd`\nFROM `db`.`cost\\$test`\nWHERE `key``field` = ${1:0};');
  const [configured]=templates([{prefix:'rb-select',body:'SELECT ${columns} FROM ${relation}',description:'Overwrite format'}])
    .filter(item=>item.prefix==='rb-select');
  assert.equal(resolveTemplate(configured,snapshot,'cost$test'),
    'SELECT `key``field`, `amount\\$usd` FROM `db`.`cost\\$test`');
  assert.throws(()=>resolveTemplate(keyed,{...snapshot,coverage:{}},'cost$test'),/metadata/);
  assert.throws(()=>templates([{prefix:'bad',body:'one'},{prefix:'bad',body:'two'}]),/distinct/);
});

test('SQL quick fixes prove exact corrections and explicit choices against a bounded table catalog',()=>{
  const catalog={database:'demo',dialect:'mysql',coverage:{tables:'loaded',columns:'loaded'},tables:[
    {name:'person',columns:[{name:'id',type:'int'},{name:'department_id',type:'int'}]},
    {name:'dept',columns:[{name:'id',type:'int'}]}
  ]};
  const table='SELECT * FROM persom';
  assert.deepEqual(sqlQuickFixes(table,table.indexOf('persom'),catalog).map(item=>item.replacement),['`person`']);
  const column='SELECT p.department_ix FROM person p';
  assert.deepEqual(sqlQuickFixes(column,column.indexOf('department_ix'),catalog).map(item=>item.replacement),['`department_id`']);
  const ambiguous='SELECT id FROM person p JOIN dept d ON p.department_id=d.id';
  assert.deepEqual(sqlQuickFixes(ambiguous,ambiguous.indexOf('id'),catalog).map(item=>item.replacement),['`p`.`id`','`d`.`id`']);
  assert.deepEqual(sqlQuickFixes('USE unknown; '+column,50,catalog),[]);
  assert.deepEqual(sqlQuickFixes(column,column.indexOf('department_ix'),{...catalog,coverage:{}}),[]);
});

test('quick fixes bind the current statement, nested scope, and tables already introduced in an ON predicate',()=>{
  const catalog={database:'demo',dialect:'mysql',coverage:{tables:'loaded',columns:'loaded'},tables:['person','dept','later']
    .map(name=>({name,columns:[{name:'id',type:'int'},{name:'department_id',type:'int'}]}))};
  const script='SELECT 1;\r\nSELECT p.id FROM person p WHERE EXISTS ('+
    'SELECT |id FROM person p JOIN dept d ON p.department_id=d.id WHERE d.id>1);\r\nSELECT 2;';
  const options=text=>sqlQuickFixes(text.replace('|',''),text.indexOf('|'),catalog);
  const fixes=options(script);
  assert.deepEqual(fixes.map(item=>item.replacement),['`p`.`id`','`d`.`id`']);
  assert.ok(fixes.every(item=>item.start===script.indexOf('|')&&item.end===item.start+2));
  assert.deepEqual(options('SELECT p.id FROM person p JOIN dept d ON |id=1 JOIN later x ON x.id=d.id')
    .map(item=>item.replacement),['`p`.`id`','`d`.`id`']);
  assert.deepEqual(options('SELECT demo.|persom.id FROM demo.person').map(item=>item.replacement),['`person`']);
  assert.deepEqual(options('SELECT other.|persom.id FROM demo.person'),[]);
  assert.deepEqual(options('USE other; '+script),[]);
});
