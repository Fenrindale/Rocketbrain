'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{browseQuery}=require('../src/db/grid');
const definition={name:'odd`table',columns:[{name:'id',kind:'integer',type:'bigint unsigned',nullable:false,primaryKey:true},{name:'label',kind:'text',type:'varchar(100)',nullable:true},{name:'amount',kind:'decimal',type:'decimal(24,8)',nullable:false},{name:'payload',kind:'binary',type:'blob',nullable:true},{name:'json',kind:'json',type:'json',nullable:true}]};
test('catalog-backed paging appends primary key tiebreakers and binds exact typed filters',()=>{
 const plan=browseQuery(definition,{page:2,pageSize:25,sort:[{column:'label',direction:'desc'},{column:'amount',direction:'asc'}],filters:[{column:'id',operator:'gte',value:{kind:'value',text:'9007199254740993'}},{column:'amount',operator:'lte',value:{kind:'value',text:'1234567890123456.12345678'}}]},'app');
 assert.match(plan.sql,/FROM `app`.`odd``table`/);assert.match(plan.sql,/WHERE `id` >= \? AND `amount` <= \?/);assert.match(plan.sql,/ORDER BY `label` DESC,`amount` ASC,`id` ASC LIMIT 26 OFFSET 50$/);
 assert.deepEqual(plan.parameters,['9007199254740993','1234567890123456.12345678']);assert.equal(plan.pageable,true);assert.match(plan.consistency,/Concurrent/);assert.equal(plan.query.sort.length,2);
 assert.equal(plan.countSql,'SELECT COUNT(*) FROM `app`.`odd``table` WHERE `id` >= ? AND `amount` <= ?');
 assert.deepEqual(plan.countParameters,plan.parameters);
});
test('literal text filters escape LIKE wildcards independently of backslash mode and support explicit NULL',()=>{
 const hostile="x%_=\\'; DROP TABLE t; --";
 const plan=browseQuery(definition,{filters:[{column:'label',operator:'contains',value:{kind:'value',text:hostile}},{column:'payload',operator:'isNull'},{column:'id',operator:'eq',value:{kind:'null'}}]},'app');
 assert.ok(!plan.sql.includes(hostile));assert.match(plan.sql,/LIKE \? ESCAPE '='/);assert.deepEqual(plan.parameters,["%x=%=_==\\'; DROP TABLE t; --%"]);assert.match(plan.sql,/`payload` IS NULL AND `id` IS NULL/);
});
test('NOT LIKE matches text that does not contain the cell value, with wildcards escaped',()=>{
 const plan=browseQuery(definition,{filters:[{column:'label',operator:'notContains',value:{kind:'value',text:'a_%'}}]},'app');
 assert.match(plan.sql,/`label` NOT LIKE \? ESCAPE '='/);assert.deepEqual(plan.parameters,['%a=_=%%']);
 assert.throws(()=>browseQuery(definition,{filters:[{column:'amount',operator:'notContains',value:{kind:'value',text:'1'}}]},'app'),/text column/);
});
test('nested OR and AND preserve precedence and exact parameter order across typed search rules',()=>{
 const match={column:'label',operator:'contains',value:{kind:'value',text:'_%'}};
 const threshold={column:'amount',operator:'gt',value:{kind:'value',text:'1234567890123456.12345678'}};
 const filters=[{logic:'or',filters:[match,{logic:'and',filters:[threshold,{column:'payload',operator:'isNull'}]}]},
  {column:'id',operator:'gte',value:{kind:'value',text:'9007199254740993'}}];
 const result=browseQuery(definition,{filters},'app');
 assert.ok(result.sql.includes("WHERE (`label` LIKE ? ESCAPE '=' OR (`amount` > ? AND `payload` IS NULL)) AND `id` >= ?"));
 assert.deepEqual(result.parameters,['%=_=%%','1234567890123456.12345678','9007199254740993']);
 assert.deepEqual(result.query.filters,filters);
 for(const bad of [{logic:'xor',filters:[match]},{logic:'or',filters:[]},{logic:'or',filters:[match],sql:'DROP TABLE other'},
  {logic:'or',filters:[{logic:'or',filters:[{logic:'or',filters:[{logic:'or',filters:[match]}]}]}]}]){
  assert.throws(()=>browseQuery(definition,{filters:[bad]},'app'),/AND or OR groups/);
 }
 assert.throws(()=>browseQuery(definition,{filters:[{logic:'or',filters:Array(11).fill(match)},{logic:'and',filters:Array(10).fill(match)}]},'app'),/20 conditions/);
});
test('browse options reject injected identifiers, raw SQL, duplicate sort, invalid types, oversized filters and unstable pages',()=>{
 const bad=[{sort:[{column:'label;DROP TABLE t',direction:'asc'}]},{sort:[{column:'id',direction:'ASC'}]},{sort:[{column:'id',direction:'asc'},{column:'id',direction:'desc'}]},{where:'1=1'},{page:-1},{page:2001},{pageSize:1001},{filters:[{column:'missing',operator:'eq',value:'x'}]},{filters:[{column:'id',operator:'contains',value:'3'}]},{filters:[{column:'id',operator:'eq',value:'18446744073709551616'}]},{filters:[{column:'amount',operator:'eq',value:'0.000000001'}]},{filters:[{column:'label',operator:'eq',value:'x'.repeat(8193)}]},{filters:[{column:'payload',operator:'eq',value:'0xff'}]},{filters:[{column:'json',operator:'eq',value:'{}'}]}];
 assert.equal(browseQuery(definition,{pageSize:1000},'app').pageSize,1000);
 assert.equal(browseQuery(definition,{pageSize:1250,all:true},'app').query.all,true);
 assert.throws(()=>browseQuery(definition,{pageSize:5000,all:true},'app'),/4,999/);
 assert.throws(()=>browseQuery(definition,{page:1,pageSize:1250,all:true},'app'),/first row/);
 for(const input of bad)assert.throws(()=>browseQuery(definition,input,'app'));
 const noPk={...definition,columns:definition.columns.map(c=>({...c,primaryKey:false}))};assert.throws(()=>browseQuery(noPk,{page:1},'app'),/primary key/);assert.equal(browseQuery(noPk,{},'app').pageable,false);
});
const {TableEditor}=require('../src/table-editor');
test('new table previews use the configured Data Editor page size while existing previews keep their query', async () => {
 let configured=50, nextId=0; const calls=[];
 const db={getSessionState:()=>({readOnly:true}),previewTable:async(_table,query)=>{
  calls.push({...query});return{edit:{modelId:`model-${calls.length}`,query},state:{readOnly:true}};
 },retainTableSnapshot(){},releaseTableSnapshot(){}};
 const results={history:[],begin(_sql,_label){const id=++nextId;this.history.push({id,state:'loading'});return id;},
  finish(id,result){const record=this.history.find(item=>item.id===id);record.result=result;record.state='done';},
  editState(){}};
 const connection={mysql:true,db,epoch:1,label:'test'};
 const editor=new TableEditor({results,connection:()=>connection,trusted:()=>true,withSession:async(_id,action)=>action(),pageSize:()=>configured});
 await editor.open({table:'one',sessionId:'console',sql:'SELECT * FROM one'});
 assert.equal(calls.at(-1).pageSize,50);
 configured=500;
 await editor.open({table:'two',sessionId:'console',sql:'SELECT * FROM two'});
 assert.equal(calls.at(-1).pageSize,500);
 assert.equal(editor.contexts.get(1).query.pageSize,50,'an existing table retains its query size');
 configured=999;
 await editor.open({table:'three',sessionId:'console',sql:'SELECT * FROM three'});
 assert.equal(calls.at(-1).pageSize,999,'a size of any kind counts');
 configured=-3;
 await editor.open({table:'four',sessionId:'console',sql:'SELECT * FROM four'});
 assert.equal(calls.at(-1).pageSize,500,'a setting that is no size falls back to the usual one');
});
function fakeHost(){
 const state={readOnly:true,inTransaction:false,transactionState:'idle',connected:true};let calls=0;const browseLog=[];
 const results={history:[{id:1,readOnly:true,state:'done',result:{edit:{modelId:'old'},state}}],finish(id,result){Object.assign(this.history[0],{result});},editState(id,patch){Object.assign(this.history[0],patch);},recordTableBrowse(id,result){browseLog.push({id,sql:result.browse.sql});}};
 const db={getSessionState:()=>state,previewTable:async(table,query)=>{calls++;return{edit:{modelId:'new'+calls,query},browse:{sql:'SELECT ...'},state};},retainTableSnapshot(){},releaseTableSnapshot(){}};
 const connection={mysql:true,db,epoch:1};const controller=new TableEditor({results,connection:()=>connection,trusted:()=>true,withSession:async(id,action)=>action()});controller.contexts.set(1,{db,epoch:1,sessionId:'grid',table:'t',query:{page:0,pageSize:200,sort:[],filters:[]}});
 return{controller,results,state,calls:()=>calls,browseLog};
}
test('host refuses browse while drafts, reviewed changes, active transactions or unknown outcomes remain',async()=>{
 const h=fakeHost(),record=h.results.history[0],query={page:1,pageSize:25,sort:[],filters:[]};
 for(const patch of [{hasDraft:true},{review:{reviewId:'r'}},{session:{inTransaction:true}},{session:{outcomeUnknown:true}},{session:{needsReconnect:true}}]){
  record.hasDraft=false;record.review=undefined;Object.assign(h.state,{inTransaction:false,outcomeUnknown:false,needsReconnect:false});if(patch.session)Object.assign(h.state,patch.session);else Object.assign(record,patch);
  await h.controller.handle(1,{type:'browseTable',query});assert.match(record.editError,/commit or roll back|drafts/i);assert.equal(h.calls(),0);
 }
 record.hasDraft=false;record.review=undefined;Object.assign(h.state,{inTransaction:false,outcomeUnknown:false,needsReconnect:false});await h.controller.handle(1,{type:'browseTable',query});assert.equal(h.calls(),1);assert.equal(h.controller.contexts.get(1).query.page,1);assert.deepEqual(h.browseLog,[{id:1,sql:'SELECT ...'}]);
});

test('Tx mode switch leaves an active session untouched when rollback confirmation is cancelled', async () => {
 const h=fakeHost(),record=h.results.history[0],context=h.controller.contexts.get(1),calls=[];
 record.readOnly=false;record.result.edit.canEdit=true;
 Object.assign(h.state,{readOnly:false,autocommit:false,inTransaction:true,transactionState:'active'});
 h.results.vscode={window:{showWarningMessage:async()=>undefined}};
 context.db.rollback=async()=>{calls.push('rollback');h.state.inTransaction=false;h.state.transactionState='idle';};
 context.db.setAutocommit=async enabled=>{calls.push('autocommit:'+enabled);h.state.autocommit=enabled;};
 await h.controller.handle(1,{type:'setTransactionMode',mode:'auto'});
 assert.match(record.editError,/unchanged/);
 assert.deepEqual(calls,[]);
 assert.equal(h.state.inTransaction,true);
 h.results.vscode.window.showWarningMessage=async()=> 'Roll Back and Switch';
 await h.controller.handle(1,{type:'setTransactionMode',mode:'auto'});
 assert.equal(record.editError,undefined);
 assert.deepEqual(calls,['rollback','autocommit:true']);
 assert.equal(h.state.autocommit,true);
});
