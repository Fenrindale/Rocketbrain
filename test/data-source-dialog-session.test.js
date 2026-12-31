'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {providers,providerFor}=require('../src/db/data-source-provider-catalog');
const {createDataSourceDialogSession}=require('../src/db/data-source-dialog-session');
const {registerConnectionProfiles}=require('../src/db/connection-profiles-vscode');
const {createConnectionProfiles}=require('../src/db/connection-profiles');
const {postgresqlRoute}=require('../src/db/postgresql-jdbc');
const {mysqlJdbcEndpointUrl,parseMysqlJdbcEndpoint}=require('../src/db/mysql-jdbc-endpoint');

const base=()=>({id:'11111111-1111-4111-8111-111111111111',name:'Local dev',group:'',color:'none',
 host:'127.0.0.1',port:3306,user:'dev',database:'app',tls:{mode:'disabled'},ssh:null});

test('failed source Test exposes only vetted driver diagnostics and clears them on successful retry',async()=>{
 const profiles=manager(),dialog=createDataSourceDialogSession(profiles,{engine:'mariadb'});
 const secret='TOKENTEST_ONLY',credentials={password:secret,openBaoToken:secret,
  clientIdentityPassphrase:secret,trustStorePassphrase:secret,sshCredential:secret};
 await dialog.dispatch({action:'edit',values:{host:'::1',port:50123,user:'reader'}});
 for(const code of ['ROCKETBRAIN_PROFILE',secret]){
  profiles.test=async()=>{throw Object.assign(Error('password='+secret),{code,sqlState:secret,serverVersion:secret});};
  const state=await dialog.dispatch({action:'test',...credentials});
  const details=state.selected.test.diagnostics;
  assert.equal(details.dbms,'MariaDB');assert.equal(details.endpoint,'[::1]:50123');
  assert.deepEqual(Object.keys(details).sort(),['dbms','endpoint','message']);
  assert.equal(JSON.stringify(state).includes(secret),false);
  assert.equal(state.selected.problems[0].message,details.message);
 }
 profiles.test=async()=>({database:'app',serverVersion:'11.4.8-MariaDB'});
 const retry=await dialog.dispatch({action:'test',...credentials});
 assert.deepEqual(retry.selected.test,{ok:true,database:'app',serverVersion:'11.4.8-MariaDB'});
 assert.deepEqual(retry.selected.problems,[]);
 assert.equal(profiles.list().length,0);
 dialog.dispose();
});

function manager(initial=[]){
 const rows=new Map(initial.map(row=>[row.id,structuredClone(row)]));
 const calls=[];
 const api={calls,failOnSaveName:null,
  list:()=>[...rows.values()].map(row=>structuredClone(row)),
  async test(request){calls.push({type:'test',profile:structuredClone(request.profile),password:request.password});
   if(request.password==='bad')throw Object.assign(Error('Credentials were rejected.'),{code:'ROCKETBRAIN_PROFILE'});
   return {database:request.profile.database,serverVersion:'8.4'};
  },
  async save(request){calls.push({type:'save',profile:structuredClone(request.profile),
   rememberPassword:request.rememberPassword,passwordPolicy:request.passwordPolicy,
   verify:request.verify,password:request.password,
   expectedRevision:request.expectedRevision,duplicateSourceId:request.duplicateSourceId});
   if(request.profile.name===api.failOnSaveName)throw Object.assign(Error('Could not save this data source.'),{code:'ROCKETBRAIN_PROFILE'});
   const old=rows.get(request.profile.id);
   if(old&&old.revision!==request.expectedRevision)throw Object.assign(Error('The profile edit is stale.'),{code:'ROCKETBRAIN_PROFILE'});
   const row={id:request.profile.id,profile:structuredClone(request.profile),
    revision:(old?.revision||0)+1,hasSavedPassword:request.rememberPassword===true,
    passwordPolicy:request.passwordPolicy};
   rows.set(row.id,row);return structuredClone(row);
  },
  async duplicate(request){calls.push({type:'duplicate',id:request.id,revision:request.revision,
   profile:structuredClone(request.profile)});
   const source=rows.get(request.id);
   if(!source||source.revision!==request.revision)
    throw Object.assign(Error('The saved profile changed.'),{code:'ROCKETBRAIN_PROFILE'});
   if(rows.has(request.profile.id))throw Error('The duplicate identity already exists.');
   const row={id:request.profile.id,profile:structuredClone(request.profile),revision:1,
    hasSavedPassword:source.hasSavedPassword===true,
    passwordPolicy:source.passwordPolicy||(source.hasSavedPassword?'forever':'never')};
   rows.set(row.id,row);return structuredClone(row);
  },
  async remove(request){calls.push({type:'remove',...request});rows.delete(request.id);return {removed:true};}
 };
 return api;
}

function schemaFixture(engine='mysql'){
 const profile={...base(),provider:engine};
 const profiles=manager([{id:profile.id,profile,revision:1,hasSavedPassword:false}]);
 const active={id:profile.id};
 const live={connection:'catalog-1',epoch:4,database:'app',generation:1};
 const selected=['app'],commits=[];
 const catalog={
  currentOffer:()=>({...live}),
  async visibleSchemas(){return {names:['app','audit','reporting'],truncated:false,kinds:[]};},
  selection:()=>({schemas:[...selected],excluded:[]}),
  async select(names,offer){
   if(JSON.stringify(offer)!==JSON.stringify(live))throw Error('The schema catalog changed.');
   commits.push([...names]);selected.splice(0,selected.length,...names);live.generation++;
   return [...names];
  }
 };
 const database={activeConnectionProfile:()=>({...active})};
 const open=()=>createDataSourceDialogSession(profiles,{selectedId:profile.id,schemaCatalog:catalog,database});
 return {profile,profiles,active,live,selected,commits,catalog,database,open};
}

test('central MySQL and MariaDB drafts default to one shared session without changing saved legacy sources',async()=>{
 for(const engine of ['mysql','mariadb']){
  const profiles=manager(),dialog=createDataSourceDialogSession(profiles,{engine});
  assert.equal(dialog.snapshot().selected.profile.sessionControl,'single-shared');
  await dialog.dispatch({action:'edit',values:{user:'dev',database:'app'}});
  const tested=await dialog.dispatch({action:'test',password:'temporary'});
  assert.equal(tested.selected.test.ok,true);
  assert.equal(profiles.calls[0].profile.sessionControl,'single-shared');
  assert.equal(profiles.list().length,0);
  await dialog.dispatch({action:'cancel'});
  assert.equal(profiles.list().length,0);

  const legacy={...base(),provider:engine};
  const saved=manager([{id:legacy.id,profile:legacy,revision:1,hasSavedPassword:false}]);
  const existing=createDataSourceDialogSession(saved,{selectedId:legacy.id});
  assert.equal(existing.snapshot().selected.profile.sessionControl,undefined);
  assert.deepEqual(existing.snapshot().pendingSessionModeChanges,[]);
  await existing.dispatch({action:'cancel'});
  assert.equal(saved.list()[0].profile.sessionControl,undefined);
 }
});

test('central Apply Changes requires No or Yes for a connected session mode edit before saving',async()=>{
 const profile={...base(),provider:'mysql',sessionControl:'single-shared'};
 const profiles=manager([{id:profile.id,profile,revision:1,hasSavedPassword:false}]);
 const decisions=[];
 const originalSave=profiles.save;
 profiles.save=async request=>{decisions.push(request.sessionModeApply);return originalSave(request);};
 const database={activeConnectionProfile:()=>({id:profile.id}),hasProfileConsole:()=>false};
 let dialog=createDataSourceDialogSession(profiles,{selectedId:profile.id,database});
 let state=await dialog.dispatch({action:'edit',values:{sessionControl:'shared-introspection'}});
 assert.deepEqual(state.pendingSessionModeChanges,[{id:profile.id,name:profile.name,
  from:'single-shared',to:'shared-introspection'}]);
 assert.equal(state.selected.profile.sessionControl,'shared-introspection');
 state=await dialog.dispatch({action:'test',password:'temporary'});
 assert.equal(state.selected.test.ok,true);
 assert.equal(profiles.list()[0].profile.sessionControl,'single-shared');
 state=await dialog.dispatch({action:'apply'});
 assert.equal(state.lastApply.failed,true);
 assert.match(state.problem.message,/Choose No or Yes/);
 assert.deepEqual(decisions,[]);
 state=await dialog.dispatch({action:'apply',sessionModeApplyById:{[profile.id]:'keep'}});
 assert.equal(state.lastApply.failed,false);
 assert.deepEqual(decisions,['keep']);
 assert.equal(profiles.list()[0].profile.sessionControl,'shared-introspection');
 await dialog.dispatch({action:'cancel'});

 dialog=createDataSourceDialogSession(profiles,{selectedId:profile.id,database});
 await dialog.dispatch({action:'edit',values:{sessionControl:'dedicated'}});
 await dialog.dispatch({action:'cancel'});
 assert.equal(profiles.list()[0].profile.sessionControl,'shared-introspection');
 dialog=createDataSourceDialogSession(profiles,{selectedId:profile.id,database});
 await dialog.dispatch({action:'edit',values:{sessionControl:'dedicated'}});
 state=await dialog.dispatch({action:'apply',sessionModeApplyById:{[profile.id]:'disconnect'}});
 assert.equal(state.lastApply.failed,false);
 assert.deepEqual(decisions,['keep','disconnect']);
 assert.equal(profiles.list()[0].profile.sessionControl,'dedicated');
});

test('MySQL and MariaDB Schemas tab stages the same catalog selection until Apply or OK',async()=>{
 for(const engine of ['mysql','mariadb']){
  const f=schemaFixture(engine);
  let dialog=f.open();
  let state=await dialog.dispatch({action:'tab',value:'Schemas'});
  assert.deepEqual(state.schemaSelection.names,['app','audit','reporting']);
  assert.deepEqual(state.schemaSelection.selected,['app']);
  assert.equal(state.schemaSelection.available,true);
  state=await dialog.dispatch({action:'schemaSelect',name:'audit',checked:true});
  assert.deepEqual(state.schemaSelection.selected,['app','audit']);
  assert.equal(state.actions.apply,true);
  assert.deepEqual(f.selected,['app']);
  state=await dialog.dispatch({action:'test'});
  assert.equal(state.selected.test.ok,true);
  assert.deepEqual(f.selected,['app']);
  await dialog.dispatch({action:'cancel'});
  assert.deepEqual(f.selected,['app']);
  assert.deepEqual(f.commits,[]);

  dialog=f.open();
  await dialog.dispatch({action:'tab',value:'Schemas'});
  await dialog.dispatch({action:'schemaSelect',name:'audit',checked:true});
  state=await dialog.dispatch({action:'apply'});
  assert.deepEqual(f.selected,['app','audit']);
  assert.deepEqual(f.commits,[['app','audit']]);
  assert.equal(state.schemaSelection.dirty,false);
  assert.equal(state.actions.apply,false);
  assert.deepEqual(state.lastApply,{attempted:1,applied:1,partial:false,failed:false});
  assert.equal(f.profiles.calls.filter(call=>call.type==='save').length,0);
  await dialog.dispatch({action:'schemaSelect',name:'reporting',checked:true});
  assert.deepEqual(f.selected,['app','audit']);
  assert.deepEqual(await dialog.dispatch({action:'ok'}),{closed:true,applied:true});
  assert.deepEqual(f.selected,['app','audit','reporting']);
 }
});

test('Default level of MySQL and MariaDB waits for Apply, reads a connected source again, and is no part of the source',async()=>{
 for(const engine of ['mysql','mariadb']){
  const f=schemaFixture(engine),{id}=f.profile,levels=new Map([[id,undefined]]),reads=[];let phase='connected';
  f.database.sources={has:one=>levels.has(one),record:()=>({db:phase==='connected'}),phaseOf:()=>phase,levelOf:one=>({own:levels.get(one)}),
   async setLevel(one,schema,level){assert.equal(schema,undefined);if(levels.get(one)===level)return [];levels.set(one,level);return ['app','audit'];},
   async refresh(one,how){reads.push([one,how.schemas,how.force]);return {failed:[]};}};
  let dialog=f.open();await dialog.dispatch({action:'tab',value:'Options'});assert.equal(dialog.snapshot().introspectionLevel,0);
  let state=await dialog.dispatch({action:'introspectionLevel',level:1});assert.deepEqual([state.introspectionLevel,state.actions.apply,levels.get(id)],[1,true,undefined]);
  state=await dialog.dispatch({action:'introspectionLevel',level:0});assert.equal(state.actions.apply,false,'back at what was set');
  await dialog.dispatch({action:'introspectionLevel',level:2});await dialog.dispatch({action:'cancel'});assert.equal(levels.get(id),undefined);
  dialog=f.open();await dialog.dispatch({action:'introspectionLevel',level:1});state=await dialog.dispatch({action:'apply'});
  assert.deepEqual([levels.get(id),state.introspectionLevel,state.actions.apply,reads],[1,1,false,[[id,['app','audit'],true]]]);
  assert.deepEqual(state.lastApply,{attempted:1,applied:1,partial:false,failed:false});assert.equal(f.profiles.calls.filter(call=>call.type==='save').length,0);
  phase='kept';await dialog.dispatch({action:'introspectionLevel',level:0});assert.deepEqual(await dialog.dispatch({action:'ok'}),{closed:true,applied:true});
  assert.equal(levels.get(id),undefined);assert.equal(reads.length,1,'nothing is connected for it');
  dialog=f.open();for(const level of [4,'1',null])await assert.rejects(dialog.dispatch({action:'introspectionLevel',level}),/introspection level/);await dialog.dispatch({action:'cancel'});
 }
 const profile={...base(),provider:'postgresql'},other=createDataSourceDialogSession(manager([{id:profile.id,profile,revision:1,hasSavedPassword:false}]),{selectedId:profile.id,database:{sources:{has:()=>true,levelOf:()=>({})}}});
 assert.notEqual(typeof other.snapshot().introspectionLevel,'number');await assert.rejects(other.dispatch({action:'introspectionLevel',level:1}),/MySQL or MariaDB/);
});

test('Schemas tab rejects stale profile revision, switched connection and unsaved source edits',async()=>{
 const f=schemaFixture(),dialog=f.open();
 await dialog.dispatch({action:'tab',value:'Schemas'});
 await dialog.dispatch({action:'schemaSelect',name:'audit',checked:true});
 await assert.rejects(dialog.dispatch({action:'edit',values:{name:'Changed'}}),
  /Apply the schema selection/);
 await f.profiles.save({profile:f.profile,expectedRevision:1,rememberPassword:false});
 let state=await dialog.dispatch({action:'schemaSelect',name:'reporting',checked:true});
 assert.match(state.problem.message,/catalog changed/);
 assert.deepEqual(state.schemaSelection.selected,['app','audit']);
 state=await dialog.dispatch({action:'apply'});
 assert.equal(state.lastApply.failed,true);
 assert.equal(state.lastApply.applied,0);
 assert.deepEqual(f.selected,['app']);

 const switched=f.open();
 await switched.dispatch({action:'tab',value:'Schemas'});
 await switched.dispatch({action:'schemaSelect',name:'audit',checked:true});
 f.active.id='other-source';
 state=await switched.dispatch({action:'apply'});
 assert.equal(state.lastApply.failed,true);
 assert.equal(state.lastApply.applied,0);
 assert.deepEqual(f.selected,['app']);
 f.active.id=f.profile.id;
 const edited=f.open();
 await edited.dispatch({action:'edit',values:{name:'Changed'}});
 state=await edited.dispatch({action:'tab',value:'Schemas'});
 assert.equal(state.schemaSelection.available,false);
 assert.match(state.schemaSelection.note,/Apply the connection settings/);
 await edited.dispatch({action:'cancel'});
});

test('a profile saved before a catalog change is reported as partial Apply without committing schemas',async()=>{
 const f=schemaFixture();
 const other={...base(),id:'22222222-2222-4222-8222-222222222222',name:'Other source',provider:'mysql'};
 await f.profiles.save({profile:other,expectedRevision:undefined,rememberPassword:false});
 const dialog=f.open();
 await dialog.dispatch({action:'tab',value:'Schemas'});
 await dialog.dispatch({action:'schemaSelect',name:'audit',checked:true});
 await dialog.dispatch({action:'select',id:other.id});
 await dialog.dispatch({action:'edit',values:{name:'Other source edited'}});
 const save=f.profiles.save;
 f.profiles.save=async request=>{const result=await save(request);f.live.generation++;return result;};
 const state=await dialog.dispatch({action:'apply'});
 assert.deepEqual(state.lastApply,{attempted:2,applied:1,partial:true,failed:true});
 assert.match(state.problem.message,/catalog changed/);
 assert.equal(f.profiles.list().find(row=>row.id===other.id).profile.name,'Other source edited');
 assert.deepEqual(f.selected,['app']);
 assert.deepEqual(f.commits,[]);
});

test('failed profile Apply leaves a staged schema selection uncommitted',async()=>{
 const f=schemaFixture();
 const other={...base(),id:'22222222-2222-4222-8222-222222222222',name:'Other source',provider:'mysql'};
 await f.profiles.save({profile:other,expectedRevision:undefined,rememberPassword:false});
 const dialog=f.open();
 await dialog.dispatch({action:'tab',value:'Schemas'});
 await dialog.dispatch({action:'schemaSelect',name:'audit',checked:true});
 await dialog.dispatch({action:'select',id:other.id});
 await dialog.dispatch({action:'edit',values:{name:'Rejected source'}});
 f.profiles.failOnSaveName='Rejected source';
 const state=await dialog.dispatch({action:'apply'});
 assert.deepEqual(state.lastApply,{attempted:2,applied:0,partial:false,failed:true});
 assert.deepEqual(f.selected,['app']);
 assert.deepEqual(f.commits,[]);
 assert.equal(f.profiles.list().find(row=>row.id===other.id).profile.name,'Other source');
});

test('51 documented provider tiers remain separate from bounded and setup-only central routes',()=>{
 const official=require('../docs/datagrip-p0-topic-triage-20261202.json')
  .gapRefinements['DG-GAP-PER-VENDOR-CAPABILITY-001'].vendors;
 assert.equal(providers.length,51);
 assert.deepEqual(providers.map(row=>[row.id,row.name,row.referenceTier]),
  official.map(row=>[row.id,row.vendor,row.supportTier]));
 assert.equal(providers.filter(row=>row.referenceTier==='complete').length,29);
 assert.equal(providers.filter(row=>row.referenceTier==='basic').length,22);
 assert.deepEqual(providers.filter(row=>row.dialogAdapter).map(row=>row.name),
   ['Amazon DynamoDB','Apache Derby','ClickHouse','CockroachDB','DuckDB','H2','HSQLDB','MariaDB','Microsoft SQL Server',
   'Microsoft SQL Server LocalDB','MySQL','Oracle','PostgreSQL','SQLite','Firebird']);
 assert.equal(providerFor('Apache Derby').rocketbrainDialogStatus,'derby-embedded-central');
 assert.equal(providerFor('Amazon DynamoDB').rocketbrainDialogStatus,'dynamodb-local-only');
  assert.equal(providerFor('ClickHouse').rocketbrainDialogStatus,'clickhouse-jdbc-central');
 assert.equal(providerFor('CockroachDB').rocketbrainDialogStatus,'cockroach-default-central');
 assert.equal(providerFor('DuckDB').rocketbrainDialogStatus,'duckdb-file-central');
 assert.equal(providerFor('H2').rocketbrainDialogStatus,'h2-jdbc-central');
 assert.equal(providerFor('HSQLDB').rocketbrainDialogStatus,'hsqldb-jdbc-central');
 assert.equal(providerFor('Firebird').rocketbrainDialogStatus,'firebird-basic-jdbc-central');
 assert.equal(providerFor('PostgreSQL').rocketbrainDialogStatus,'jdbc-central');
 assert.equal(providerFor('SQLite').rocketbrainDialogStatus,'sqlite-file-central');
 assert.equal(providerFor('Microsoft SQL Server').rocketbrainDialogStatus,'sqlserver-default-central');
 assert.equal(providerFor('Microsoft SQL Server LocalDB').rocketbrainDialogStatus,'localdb-setup-only');
 assert.equal(providerFor('Oracle').rocketbrainDialogStatus,'oracle-jdbc-central');
});

test('MySQL and MariaDB start with their observed default General values without persisting a draft',()=>{
 for(const engine of ['mysql','mariadb']){
  const profiles=manager(),dialog=createDataSourceDialogSession(profiles,{engine});
  const state=dialog.snapshot();
  assert.equal(state.selected.engine,engine);
  assert.equal(state.selected.profile.provider,engine);
  assert.equal(state.selected.profile.name,'@localhost');
  assert.equal(state.selected.profile.host,'localhost');
  assert.equal(state.selected.profile.port,3306);
  assert.equal(state.selected.profile.database,'');
  assert.equal(state.selected.profile.connectionType,'default');
  assert.equal(state.selected.profile.jdbcUrl,`jdbc:${engine}://localhost:3306`);
  assert.equal(state.selected.profile.authMode,'user-password');
  assert.equal(state.selected.passwordPolicy,'forever');
  assert.equal(profiles.list().length,0);
 }
});

test('MySQL and MariaDB comments stay in drafts until Apply and survive selection, reopen, duplicate and removal',async()=>{
 for(const engine of ['mysql','mariadb']){
  const profiles=manager();
  const cancelled=createDataSourceDialogSession(profiles,{engine});
  await cancelled.dispatch({action:'edit',values:{user:'dev',database:'app',comment:'Reporting source'}});
  assert.equal(cancelled.snapshot().selected.profile.comment,'Reporting source');
  await cancelled.dispatch({action:'cancel'});
  assert.equal(profiles.list().length,0);

  const dialog=createDataSourceDialogSession(profiles,{engine});
  const id=dialog.snapshot().selectedId;
  await dialog.dispatch({action:'edit',values:{user:'dev',database:'app',comment:'  Reporting source  '}});
  await dialog.dispatch({action:'passwordPolicy',value:'never'});
  let state=await dialog.dispatch({action:'apply'});
  assert.equal(state.problem,null);
  assert.equal(state.selected.profile.comment,'Reporting source');
  assert.equal(profiles.list()[0].profile.comment,'Reporting source');
  await dialog.dispatch({action:'cancel'});

  const reopened=createDataSourceDialogSession(profiles,{selectedId:id});
  assert.equal(reopened.snapshot().selected.profile.comment,'Reporting source');
  state=await reopened.dispatch({action:'duplicate'});
  assert.equal(state.selected.profile.comment,'Reporting source');
  const copyId=state.selectedId;
  await reopened.dispatch({action:'edit',values:{comment:'Staging source'}});
  state=await reopened.dispatch({action:'apply'});
  assert.equal(state.problem,null);
  assert.equal(profiles.list().find(row=>row.id===copyId).profile.comment,'Staging source');
  assert.equal(profiles.list().find(row=>row.id===id).profile.comment,'Reporting source');
  await reopened.dispatch({action:'select',id});
  assert.equal(reopened.snapshot().selected.profile.comment,'Reporting source');
  await reopened.dispatch({action:'remove'});
  await reopened.dispatch({action:'cancel'});
  assert.equal(profiles.list().length,2);

  const cleanup=createDataSourceDialogSession(profiles,{selectedId:copyId});
  await cleanup.dispatch({action:'remove'});
  state=await cleanup.dispatch({action:'apply'});
  assert.equal(state.problem,null);
  assert.equal(profiles.list().some(row=>row.id===copyId),false);
  assert.equal(profiles.list()[0].profile.comment,'Reporting source');
 }
});

test('MySQL comment edit rejects credentials and oversized or multiline text before a draft changes',async()=>{
 const profiles=manager(),dialog=createDataSourceDialogSession(profiles,{engine:'mysql'});
 for(const comment of ['password=private','jdbc:mysql://user:private@localhost:3306/app',
  ['-----BEGIN','PRIVATE KEY-----'].join(' '),'x'.repeat(1025),'first\nsecond']){
  await assert.rejects(dialog.dispatch({action:'edit',values:{comment}}));
  assert.equal(dialog.snapshot().selected.profile.comment,undefined);
 }
 assert.equal(profiles.calls.length,0);
});

test('an explicit missing source never selects a different saved profile',async()=>{
 const saved=base(),profiles=manager([{id:saved.id,profile:saved,revision:1,hasSavedPassword:false}]);
 const missing='22222222-2222-4222-8222-222222222222';
 const dialog=createDataSourceDialogSession(profiles,{selectedId:missing});
 const state=dialog.snapshot();
 assert.equal(state.selectedId,null);
 assert.equal(state.selected,null);
 assert.deepEqual(state.dataSources.map(row=>row.id),[saved.id]);
 await assert.rejects(dialog.dispatch({action:'edit',values:{name:'Wrong source'}}),/Select a data source first/);
 assert.equal(profiles.calls.length,0);

 const sqliteId='33333333-3333-4333-8333-333333333333';
 const sqlite={list:()=>[{id:sqliteId,engine:'sqlite',profile:{id:sqliteId,name:'Local SQLite'}}]};
 const defaultDialog=createDataSourceDialogSession(manager(),{sqliteAdapter:sqlite});
 assert.equal(defaultDialog.snapshot().selectedId,sqliteId);
 assert.equal(defaultDialog.snapshot().selected.profile.name,'Local SQLite');
});

test('legacy saved sources infer MariaDB only from an explicit server version and leave unknown providers unclassified',async()=>{
 const old=base();
 const mariadb=manager([{id:old.id,profile:old,revision:1,hasSavedPassword:false,
  observed:{serverVersion:'11.4.8-MariaDB'}}]);
 const observed=createDataSourceDialogSession(mariadb,{selectedId:old.id});
 let state=observed.snapshot();
 assert.equal(state.selected.engine,'mariadb');
 assert.equal(state.selected.profile.jdbcUrl,'jdbc:mariadb://127.0.0.1:3306/app');
 await observed.dispatch({action:'edit',values:{name:'Verified MariaDB'}});
 state=await observed.dispatch({action:'apply'});
 assert.equal(state.problem,null);
 assert.equal(mariadb.list()[0].profile.provider,'mariadb');

 const unknown=manager([{id:old.id,profile:old,revision:1,hasSavedPassword:false,
  observed:{serverVersion:'8.4.13'}}]);
 const unclassified=createDataSourceDialogSession(unknown,{selectedId:old.id});
 state=unclassified.snapshot();
 assert.equal(state.selected.engine,'mysql-family');
 assert.equal(state.selected.profile.provider,'mysql-family');
 assert.equal(state.selected.profile.jdbcUrl,undefined);
 await assert.rejects(unclassified.dispatch({action:'edit',values:{connectionType:'url-only'}}),
  /Choose MySQL or MariaDB/);
 await unclassified.dispatch({action:'edit',values:{name:'Still unclassified'}});
 state=await unclassified.dispatch({action:'apply'});
 assert.equal(state.problem,null);
 assert.equal(unknown.list()[0].profile.provider,undefined);
 const reopen=createDataSourceDialogSession(unknown,{selectedId:old.id});
 state=await reopen.dispatch({action:'edit',values:{provider:'mysql'}});
 assert.equal(state.selected.profile.jdbcUrl,'jdbc:mysql://127.0.0.1:3306/app');
 state=await reopen.dispatch({action:'apply'});
 assert.equal(state.problem,null);
 assert.equal(unknown.list()[0].profile.provider,'mysql');
});

test('MySQL URL only binds the parsed endpoint for Test, Apply and reopen without URL secrets',async()=>{
 const profiles=manager(),dialog=createDataSourceDialogSession(profiles,{engine:'mysql'});
 const id=dialog.snapshot().selectedId;
 await dialog.dispatch({action:'edit',values:{user:'dev'}});
 let state=await dialog.dispatch({action:'edit',values:{connectionType:'url-only'}});
 assert.equal(state.selected.profile.jdbcUrl,'jdbc:mysql://localhost:3306');
 state=await dialog.dispatch({action:'edit',values:{jdbcUrl:'jdbc:mysql://127.0.0.1:3307/app'}});
 assert.equal(state.selected.profile.host,'127.0.0.1');
 assert.equal(state.selected.profile.port,3307);
 assert.equal(state.selected.profile.database,'app');
 await assert.rejects(dialog.dispatch({action:'edit',values:{host:'elsewhere'}}),/Edit the JDBC URL/);
 await assert.rejects(dialog.dispatch({action:'edit',values:{jdbcUrl:
  'jdbc:mysql://127.0.0.1:3307/app?password=secret'}}),/without credentials or URL options/);
 await assert.rejects(dialog.dispatch({action:'edit',values:{jdbcUrl:
  'jdbc:mariadb://127.0.0.1:3307/app'}}),/jdbc:mysql/);
 await dialog.dispatch({action:'passwordPolicy',value:'never'});
 state=await dialog.dispatch({action:'test',password:'transient'});
 assert.equal(state.selected.test.ok,true);
 assert.equal(profiles.list().length,0);
 state=await dialog.dispatch({action:'apply'});
 assert.equal(state.problem,null);
 assert.equal(profiles.list()[0].profile.provider,'mysql');
 assert.equal(profiles.list()[0].profile.connectionType,'url-only');
 assert.equal(profiles.list()[0].profile.jdbcUrl,'jdbc:mysql://127.0.0.1:3307/app');
 const reopened=createDataSourceDialogSession(profiles,{selectedId:id});
 assert.equal(reopened.snapshot().selected.engine,'mysql');
 assert.equal(reopened.snapshot().selected.profile.jdbcUrl,'jdbc:mysql://127.0.0.1:3307/app');
 await reopened.dispatch({action:'edit',values:{jdbcUrl:'jdbc:mysql://127.0.0.2:3307/app'}});
 await reopened.dispatch({action:'cancel'});
 assert.equal(profiles.list()[0].profile.host,'127.0.0.1');
});

test('MariaDB Unix Socket mode uses a named pipe only when selected and No auth never retains credentials',async()=>{
 const profiles=manager(),dialog=createDataSourceDialogSession(profiles,{engine:'mariadb'});
 await dialog.dispatch({action:'edit',values:{user:'dev',database:'app'}});
 let state=await dialog.dispatch({action:'edit',values:{connectionType:'unix-socket'}});
 assert.equal(state.selected.profile.host,undefined);
 assert.equal(state.selected.profile.socketPath,'');
 state=await dialog.dispatch({action:'edit',values:{socketPath:'\\\\.\\pipe\\MariaDB',authMode:'no-auth'}});
 assert.equal(state.selected.profile.transport.kind,'named-pipe');
 assert.equal(state.selected.profile.authMode,'no-auth');
 assert.equal(state.selected.passwordPolicy,'never');
 await assert.rejects(dialog.dispatch({action:'passwordPolicy',value:'forever'}),/No auth cannot retain/);
 await assert.rejects(dialog.dispatch({action:'edit',values:{host:'localhost'}}),/socket path/);
 state=await dialog.dispatch({action:'test'});
 assert.equal(state.selected.test.ok,true);
 state=await dialog.dispatch({action:'apply'});
 assert.equal(state.problem,null);
 assert.equal(profiles.list()[0].profile.transport.kind,'named-pipe');
 assert.equal(profiles.list()[0].profile.auth.kind,'password-free');
 const reopened=createDataSourceDialogSession(profiles,{selectedId:state.selectedId});
 assert.equal(reopened.snapshot().selected.engine,'mariadb');
 assert.equal(reopened.snapshot().selected.profile.socketPath,'\\\\.\\pipe\\MariaDB');
});

test('MySQL JDBC endpoint parser accepts only a matching simple single host URL',()=>{
 assert.equal(mysqlJdbcEndpointUrl({provider:'mysql',host:'localhost',port:3306,database:''}),
  'jdbc:mysql://localhost:3306');
 assert.deepEqual(parseMysqlJdbcEndpoint('jdbc:mariadb://localhost:3306/app','mariadb'),
  {provider:'mariadb',host:'localhost',port:3306,database:'app'});
 for(const value of ['jdbc:mysql://user:pass@localhost:3306/app','jdbc:mysql://localhost:3306/app?sslMode=disable',
  'jdbc:mysql://localhost:3306,other:3306/app','jdbc:mysql://localhost:3306/app#fragment'])
  assert.throws(()=>parseMysqlJdbcEndpoint(value,'mysql'),/without credentials or URL options/);
});

test('new source Test does not persist; Apply stores metadata without connection for Never',async()=>{
 const profiles=manager(),dialog=createDataSourceDialogSession(profiles);
 let state=await dialog.dispatch({action:'add',provider:'MySQL'});
 const id=state.selectedId;
 state=await dialog.dispatch({action:'edit',values:{name:'Local dev',user:'dev',database:'app'}});
 assert.equal(state.selected.profile.name,'Local dev');
 state=await dialog.dispatch({action:'test',password:'temporary-secret'});
 assert.deepEqual(state.selected.test,{ok:true,database:'app',serverVersion:'8.4'});
 assert.equal(profiles.list().length,0);
 assert.equal(JSON.stringify(state).includes('temporary-secret'),false);
 await dialog.dispatch({action:'passwordPolicy',value:'never'});
 state=await dialog.dispatch({action:'apply',credentialsById:{[id]:{password:'temporary-secret'}}});
 assert.equal(profiles.list().length,1);
 assert.equal(profiles.calls.find(call=>call.type==='save').rememberPassword,false);
 assert.equal(profiles.calls.find(call=>call.type==='save').verify,false);
 assert.equal(state.actions.apply,false);
});

test('Cancel discards a staged duplicate without creating a credential',async()=>{
 const saved={id:base().id,profile:base(),revision:4,hasSavedPassword:true};
 const profiles=manager([saved]),dialog=createDataSourceDialogSession(profiles,{selectedId:saved.id});
 let state=await dialog.dispatch({action:'duplicate'});
 assert.equal(state.selected.profile.name,'Local dev [2]');
 assert.equal(state.selected.passwordPolicy,'forever');
 assert.equal(state.selected.hasSavedPassword,false);
 await dialog.dispatch({action:'edit',values:{name:'Another'}});
 await dialog.dispatch({action:'remove'});
 await dialog.dispatch({action:'select',id:saved.id});
 await dialog.dispatch({action:'edit',values:{name:'Changed'}});
 assert.deepEqual(await dialog.dispatch({action:'cancel'}),{closed:true,applied:false});
 assert.equal(profiles.list().length,1);
 assert.equal(profiles.list()[0].profile.name,'Local dev');
 assert.equal(profiles.calls.length,0);
 assert.throws(()=>dialog.snapshot(),/closed/);
});

test('Ctrl+D opens an unsaved numbered duplicate and only Apply persists its edited name',async()=>{
 const saved={id:base().id,profile:base(),revision:4,hasSavedPassword:true};
 const profiles=manager([saved]);
 const cancelled=createDataSourceDialogSession(profiles,{selectedId:saved.id,startDuplicate:true});
 let state=cancelled.snapshot();
 assert.equal(state.selected.profile.name,'Local dev [2]');
 assert.equal(state.dataSources.find(row=>row.id===state.selectedId).created,true);
 assert.equal(state.selected.hasSavedPassword,false);
 assert.equal(state.selected.passwordPolicy,'forever');
 assert.equal(state.actions.apply,true);
 assert.equal(profiles.list().length,1);
 assert.deepEqual(await cancelled.dispatch({action:'cancel'}),{closed:true,applied:false});
 assert.equal(profiles.calls.length,0);

 const applied=createDataSourceDialogSession(profiles,{selectedId:saved.id,startDuplicate:true});
 state=applied.snapshot();
 await applied.dispatch({action:'edit',values:{name:'Local dev staging'}});
 state=await applied.dispatch({action:'apply'});
 assert.equal(state.actions.apply,false);
 assert.equal(state.appliedChanges,1);
 assert.equal(profiles.list().length,2);
 const copy=profiles.list().find(row=>row.id!==saved.id);
 assert.equal(copy.profile.name,'Local dev staging');
 assert.equal(copy.hasSavedPassword,true);
 assert.equal(profiles.calls.filter(call=>call.type==='duplicate').length,1);
 assert.equal(profiles.calls.filter(call=>call.type==='save').length,0);
 assert.deepEqual(await applied.dispatch({action:'cancel'}),{closed:true,applied:true});
 assert.equal(profiles.list().length,2);

 const numbered=createDataSourceDialogSession(profiles,{selectedId:saved.id,startDuplicate:true});
 assert.equal(numbered.snapshot().selected.profile.name,'Local dev [2]');
 await numbered.dispatch({action:'cancel'});
 const sameName=createDataSourceDialogSession(manager([saved,{...copy,profile:{...copy.profile,name:'Local dev [2]'}}]),
  {selectedId:saved.id,startDuplicate:true});
 assert.equal(sameName.snapshot().selected.profile.name,'Local dev [3]');
 await sameName.dispatch({action:'cancel'});
});

test('Data Sources Ctrl+D copies a same-project MySQL credential only after Apply',async t=>{
 const values=new Map(),secretValues=new Map();
 const profiles=createConnectionProfiles({
  state:{get:(key,fallback)=>values.get(key)??fallback,
   async update(key,value){values.set(key,structuredClone(value));}},
  secrets:{get:async key=>secretValues.get(key),
   store:async(key,value)=>{secretValues.set(key,value);},
   delete:async key=>{secretValues.delete(key);}},
  isTrusted:()=>true,connect:async()=>{},disconnect:async()=>{},
  createService:()=>({async metadata(){return {database:'app',tables:[],views:[]};},
   async _metadataQuery(sql){return {rows:sql.startsWith('SELECT VERSION')
    ?[['8.4','app','dev@localhost']]:[['app']]};},async dispose(){}})
 });
 t.after(()=>profiles.dispose());
 const source=await profiles.save({profile:{...base(),provider:'mysql'},
  password:'same-project-secret',rememberPassword:true});
 const dialog=createDataSourceDialogSession(profiles,{selectedId:source.id,startDuplicate:true});
 let state=dialog.snapshot();
 assert.equal(state.selected.passwordPolicy,'forever');
 assert.equal(state.selected.hasSavedPassword,false);
 assert.equal(JSON.stringify(state).includes('same-project-secret'),false);
 assert.equal(secretValues.size,1);
 state=await dialog.dispatch({action:'apply'});
 assert.equal(state.problem,null);
 assert.equal(profiles.list().length,2);
 assert.equal(secretValues.size,2);
 const copy=profiles.list().find(row=>row.id!==source.id);
 assert.equal(copy.hasSavedPassword,true);
 assert.equal(copy.verifiedAt,null);
 assert.equal(await profiles.availablePassword(copy.id),true);
 assert.equal(JSON.stringify([...values]).includes('same-project-secret'),false);
 assert.equal(JSON.stringify(state).includes('same-project-secret'),false);
});

test('removing the original and applying its staged duplicate fails before either write',async()=>{
 const saved={id:base().id,profile:base(),revision:2,
  passwordPolicy:'forever',hasSavedPassword:true};
 const profiles=manager([saved]);
 const dialog=createDataSourceDialogSession(profiles,{selectedId:saved.id,startDuplicate:true});
 await dialog.dispatch({action:'select',id:saved.id});
 await dialog.dispatch({action:'remove'});
 const state=await dialog.dispatch({action:'apply'});
 assert.match(state.problem.message,/Apply the duplicate before removing/);
 assert.equal(state.lastApply.applied,0);
 assert.equal(profiles.list().length,1);
 assert.equal(profiles.calls.length,0);
});

test('a duplicate of an edited saved source applies before the source revision changes',async()=>{
 const saved={id:base().id,profile:base(),revision:2,
  passwordPolicy:'forever',hasSavedPassword:true};
 const profiles=manager([saved]);
 const dialog=createDataSourceDialogSession(profiles,{selectedId:saved.id});
 await dialog.dispatch({action:'edit',values:{name:'Local dev renamed'}});
 const duplicate=await dialog.dispatch({action:'duplicate'});
 assert.equal(duplicate.selected.profile.name,'Local dev renamed [2]');
 const state=await dialog.dispatch({action:'apply'});
 assert.equal(state.problem,null);
 assert.equal(state.lastApply.applied,2);
 assert.equal(state.lastApply.partial,false);
 assert.equal(profiles.calls[0].type,'duplicate');
 assert.equal(profiles.calls[1].type,'save');
 assert.equal(profiles.list().length,2);
});

test('a duplicate of a pending password edit uses that new password for both staged sources',async()=>{
 const saved={id:base().id,profile:base(),revision:2,
  passwordPolicy:'forever',hasSavedPassword:true};
 const profiles=manager([saved]);
 const dialog=createDataSourceDialogSession(profiles,{selectedId:saved.id});
 await dialog.dispatch({action:'edit',values:{name:'Local dev renamed'}});
 const copy=await dialog.dispatch({action:'duplicate'});
 const state=await dialog.dispatch({action:'apply',credentialsById:{
  [saved.id]:{password:'new-project-secret'}}});
 assert.equal(state.problem,null);
 assert.equal(profiles.calls.filter(call=>call.type==='duplicate').length,0);
 const saves=profiles.calls.filter(call=>call.type==='save');
 assert.deepEqual(saves.map(call=>call.profile.id),[copy.selectedId,saved.id]);
 assert.deepEqual(saves.map(call=>call.password),['new-project-secret','new-project-secret']);
 assert.equal(JSON.stringify(state).includes('new-project-secret'),false);
});

test('a global source copy with changed password policy keeps its source scope on Apply',async()=>{
 const profile=base();
 const saved={id:profile.id,profile,revision:1,scope:'global',
  passwordPolicy:'forever',hasSavedPassword:true};
 const profiles=manager([saved]);
 const dialog=createDataSourceDialogSession(profiles,{selectedId:saved.id});
 assert.equal(dialog.snapshot().selected.scope,'global');
 const staged=await dialog.dispatch({action:'duplicate'});
 assert.equal(staged.selected.scope,'global');
 assert.equal(staged.dataSources.at(-1).scope,'global');
 await dialog.dispatch({action:'passwordPolicy',value:'never'});
 const applied=await dialog.dispatch({action:'apply'});
 assert.equal(applied.problem,null);
 assert.equal(profiles.calls.at(-1).type,'save');
 assert.equal(profiles.calls.at(-1).duplicateSourceId,saved.id);
});

test('numbered duplicate reserves suffix space within the 120-character profile name limit',async()=>{
 const sourceName='x'.repeat(120),source=base();source.name=sourceName;
 const saved={id:source.id,profile:source,revision:1,hasSavedPassword:false};
 const profiles=manager([saved]);
 const dialog=createDataSourceDialogSession(profiles,{selectedId:source.id,startDuplicate:true});
 const draft=dialog.snapshot().selected.profile;
 assert.equal(draft.name,'x'.repeat(116)+' [2]');
 assert.equal(draft.name.length,120);
 const applied=await dialog.dispatch({action:'apply'});
 assert.equal(applied.appliedChanges,1);
 assert.equal(profiles.list().find(row=>row.id===draft.id).profile.name,draft.name);
 await dialog.dispatch({action:'cancel'});

 const wide=base();wide.name='x'.repeat(115)+'😀'+'y'.repeat(3);
 const unicode=createDataSourceDialogSession(manager([{id:wide.id,profile:wide,revision:1,hasSavedPassword:false}]),
  {selectedId:wide.id,startDuplicate:true});
 const numbered=unicode.snapshot().selected.profile.name;
 assert.equal(numbered.endsWith(' [2]'),true);
 assert.ok(numbered.length<=120);
 assert.equal(/[\uD800-\uDBFF]$/u.test(numbered.slice(0,-4)),false);
 await unicode.dispatch({action:'cancel'});
});

test('removal is deferred until Apply and uses the observed revision',async()=>{
 const saved={id:base().id,profile:base(),revision:4,hasSavedPassword:false};
 const profiles=manager([saved]),dialog=createDataSourceDialogSession(profiles,{selectedId:saved.id});
 let state=await dialog.dispatch({action:'remove'});
 assert.equal(state.dataSources.length,0);
 assert.equal(profiles.list().length,1);
 state=await dialog.dispatch({action:'apply'});
 assert.equal(state.pendingRemovals.length,0);
 assert.deepEqual(profiles.calls[0],{type:'remove',id:saved.id,expectedRevision:4,disconnect:false});
 assert.equal(profiles.list().length,0);
});

test('MySQL family forwards session and run lifetimes without silently selecting Forever',async()=>{
 const profiles=manager(),dialog=createDataSourceDialogSession(profiles,{engine:'mariadb'});
 let state=dialog.snapshot();
 assert.equal(state.selected.engine,'mariadb');
 await dialog.dispatch({action:'edit',values:{user:'dev',database:'app'}});
 await dialog.dispatch({action:'passwordPolicy',value:'forSession'});
 state=await dialog.dispatch({action:'apply',credentialsById:{[state.selectedId]:{password:'saved-secret'}}});
 assert.equal(state.problem,null);
 assert.equal(profiles.list().length,1);
 assert.equal(profiles.calls.find(call=>call.type==='save').rememberPassword,false);
 assert.equal(profiles.calls.find(call=>call.type==='save').verify,false);
 assert.equal(JSON.stringify(state).includes('saved-secret'),false);
 assert.equal(state.selected.passwordPolicy,'forSession');
 assert.equal(profiles.calls.find(call=>call.type==='save').passwordPolicy,'forSession');
 const next=createDataSourceDialogSession(profiles,{selectedId:state.selectedId});
 await next.dispatch({action:'passwordPolicy',value:'untilRestart'});
 const run=await next.dispatch({action:'apply',credentialsById:{[state.selectedId]:{password:'run-secret'}}});
 assert.equal(run.problem,null);
 assert.equal(run.selected.passwordPolicy,'untilRestart');
 assert.equal(profiles.calls.at(-1).passwordPolicy,'untilRestart');
 assert.equal(profiles.calls.at(-1).rememberPassword,false);
 assert.equal(JSON.stringify(run).includes('run-secret'),false);
});

test('provider selection never makes unsupported providers connectable',async()=>{
 const profiles=manager(),dialog=createDataSourceDialogSession(profiles);
 let state=await dialog.dispatch({action:'driver',id:'DG-VENDOR-23'});
 assert.equal(state.section,'Drivers');
 assert.equal(state.driverId,'DG-VENDOR-23');
 state=await dialog.dispatch({action:'add',provider:'Oracle'});
 assert.match(state.problem.message,/no central dialog adapter/);
 assert.equal(state.driverId,'DG-VENDOR-23');
 state=await dialog.dispatch({action:'add',provider:'PostgreSQL'});
 assert.match(state.problem.message,/no central dialog adapter/);
 assert.equal(state.driverId,'DG-VENDOR-24');
 assert.equal(profiles.calls.length,0);
});

test('Go to Driver keeps the selected MariaDB source draft through Back and Forward',async()=>{
 const profile={...base(),provider:'mariadb'};
 const profiles=manager([{id:profile.id,profile,revision:1,hasSavedPassword:false}]);
 const dialog=createDataSourceDialogSession(profiles,{selectedId:profile.id});
 const driver=providerFor('mariadb');
 let state=await dialog.dispatch({action:'edit',values:{name:'Unsaved MariaDB name'}});
 assert.equal(state.canBack,false);
 assert.equal(state.canForward,false);

 state=await dialog.dispatch({action:'driver',id:driver.id});
 assert.equal(state.section,'Drivers');
 assert.equal(state.tab,'General');
 assert.equal(state.driverId,driver.id);
 assert.equal(state.selectedId,profile.id);
 assert.equal(state.canBack,true);
 assert.equal(state.canForward,false);

 state=await dialog.dispatch({action:'back'});
 assert.equal(state.section,'Data Sources');
 assert.equal(state.tab,'General');
 assert.equal(state.selectedId,profile.id);
 assert.equal(state.selected.profile.name,'Unsaved MariaDB name');
 assert.equal(state.canBack,false);
 assert.equal(state.canForward,true);

 state=await dialog.dispatch({action:'forward'});
 assert.equal(state.section,'Drivers');
 assert.equal(state.driverId,driver.id);
 assert.equal(state.canBack,true);
 assert.equal(state.canForward,false);

 state=await dialog.dispatch({action:'back'});
 assert.equal(state.selected.profile.name,'Unsaved MariaDB name');
 assert.equal(profiles.list()[0].profile.name,profile.name);
 assert.equal(profiles.calls.length,0);
 await dialog.dispatch({action:'cancel'});
});

test('Go to Driver preserves Back and Forward for a custom JDBC driver',async()=>{
 const sourceId='33333333-3333-4333-8333-333333333333';
 const driverId='44444444-4444-4444-8444-444444444444';
 const source={id:sourceId,profile:{id:sourceId,name:'Custom source',driverId,
  jdbcUrl:'jdbc:custom://localhost/app',user:'dev'},revision:1,engine:'custom-jdbc',hasSavedPassword:false};
 const driver={id:driverId,profile:{id:driverId,name:'Custom driver',driverClass:'org.example.Driver',
  jar:'C:\\drivers\\example.jar',urlTemplate:'jdbc:custom://{host}/{database}',user:'dev'},revision:1};
 const profiles=manager();
 const customJdbcAdapter={list:()=>[structuredClone(source)]};
 const driverAdapter={list:()=>[structuredClone(driver)]};
 const dialog=createDataSourceDialogSession(profiles,{selectedId:sourceId,customJdbcAdapter,driverAdapter});
 let state=await dialog.dispatch({action:'edit',values:{name:'Unsaved custom source'}});
 assert.equal(state.canBack,false);
 state=await dialog.dispatch({action:'driverSelect',id:driverId});
 assert.equal(state.section,'Drivers');
 assert.equal(state.selectedDriverId,driverId);
 assert.equal(state.canBack,true);
 state=await dialog.dispatch({action:'back'});
 assert.equal(state.section,'Data Sources');
 assert.equal(state.selectedId,sourceId);
 assert.equal(state.selected.profile.name,'Unsaved custom source');
 assert.equal(state.canForward,true);
 state=await dialog.dispatch({action:'forward'});
 assert.equal(state.section,'Drivers');
 assert.equal(state.selectedDriverId,driverId);
 assert.equal(state.canBack,true);
 assert.equal(customJdbcAdapter.list()[0].profile.name,'Custom source');
 assert.equal(profiles.calls.length,0);
 await dialog.dispatch({action:'cancel'});
});

test('Go to Driver preserves an unsaved Schemas selection and skips no-op history',async()=>{
 const f=schemaFixture('mariadb'),dialog=f.open();
 let state=await dialog.dispatch({action:'tab',value:'Schemas'});
 assert.equal(state.schemaSelection.available,true);
 state=await dialog.dispatch({action:'schemaSelect',name:'audit',checked:true});
 assert.equal(state.schemaSelection.dirty,true);

 state=await dialog.dispatch({action:'driver',id:providerFor('mariadb').id});
 assert.equal(state.tab,'General');
 state=await dialog.dispatch({action:'back'});
 assert.equal(state.section,'Data Sources');
 assert.equal(state.tab,'Schemas');
 assert.deepEqual(state.schemaSelection.selected,['app','audit']);
 assert.equal(state.schemaSelection.dirty,true);
 state=await dialog.dispatch({action:'back'});
 assert.equal(state.section,'Data Sources');
 assert.equal(state.canBack,false);
 assert.equal(state.canForward,true);
 state=await dialog.dispatch({action:'forward'});
 assert.equal(state.section,'Drivers');
 assert.equal(state.tab,'General');
 assert.deepEqual(f.commits,[]);
 assert.equal(f.profiles.calls.length,0);
});

test('direct rail switching has no Back destination and empty sections reject creation',async()=>{
 const profile={...base(),provider:'mariadb'};
 const profiles=manager([{id:profile.id,profile,revision:1,hasSavedPassword:false}]);
 const dialog=createDataSourceDialogSession(profiles,{selectedId:profile.id});
 await dialog.dispatch({action:'edit',values:{name:'Unapplied source'}});
 let state=await dialog.dispatch({action:'driver',id:providerFor('mariadb').id});
 assert.equal(state.canBack,true);

 state=await dialog.dispatch({action:'section',value:'Clouds'});
 assert.equal(state.section,'Clouds');
 assert.deepEqual(state.clouds,[]);
 assert.equal(state.sectionAvailability.canAdd,false);
 assert.match(state.sectionAvailability.reason,/not yet supported/);
 assert.equal(state.canBack,false);
 assert.equal(state.canForward,false);
 await assert.rejects(dialog.dispatch({action:'add',provider:'mariadb'}),/Cloud data sources are not yet supported/);
 await assert.rejects(dialog.dispatch({action:'remove'}),/Cloud data sources are not yet supported/);

 state=await dialog.dispatch({action:'section',value:'DDL Mappings'});
 assert.equal(state.section,'DDL Mappings');
 assert.deepEqual(state.ddlMappings,[]);
 assert.equal(state.sectionAvailability.canAdd,false);
 await assert.rejects(dialog.dispatch({action:'add'}),/DDL mappings are not yet supported/);
 state=await dialog.dispatch({action:'section',value:'Data Sources'});
 assert.equal(state.selectedId,profile.id);
 assert.equal(state.selected.profile.name,'Unapplied source');
 assert.equal(state.sectionAvailability,null);
 assert.equal(state.canBack,false);
 assert.deepEqual(profiles.list()[0].profile,profile);
 assert.equal(profiles.calls.length,0);
});

test('PostgreSQL stays in the central draft, tests without persistence, and survives reopening after Apply',async()=>{
 const mysql=manager(),saved=new Map(),calls=[];
 const jdbc={
  list:()=>[...saved.values()].map(row=>structuredClone(row)),
  normalize(profile){
   if(!profile.jar||!profile.user||!profile.schema)throw Error('Enter an approved PostgreSQL driver and route.');
   return profile;
  },
  async test({profile,password}){calls.push(['test',profile.name,password]);
   return{database:profile.database,serverVersion:'17.0'};},
  async save({profile,expectedRevision}){
   calls.push(['save',profile.name,expectedRevision]);
   const row={id:profile.id,profile:structuredClone(profile),revision:(expectedRevision||0)+1,
    engine:'postgresql',hasSavedPassword:false};saved.set(row.id,row);return row;
  },
  async remove({id}){saved.delete(id);return{removed:true};}
 };
 const dialog=createDataSourceDialogSession(mysql,{jdbcAdapter:jdbc,engine:'PostgreSQL'});
 let state=dialog.snapshot();
 assert.equal(state.selected.engine,'postgresql');
 assert.equal(state.selected.profile.port,5432);
 assert.equal(state.selected.profile.schema,'public');
 assert.equal(state.drivers.find(row=>row.name==='PostgreSQL').dialogAdapter,'postgresql');
 await dialog.dispatch({action:'edit',values:{name:'Local PostgreSQL',user:'dev',jar:'C:\\driver.jar'}});
 state=await dialog.dispatch({action:'test',password:'temporary-secret'});
 assert.deepEqual(state.selected.test,{ok:true,database:'postgres',serverVersion:'17.0'});
 assert.equal(saved.size,0);
 assert.doesNotMatch(JSON.stringify(state),/temporary-secret/);
 state=await dialog.dispatch({action:'apply'});
 assert.equal(saved.size,1);
 assert.equal(state.selected.engine,'postgresql');
 assert.equal(state.actions.apply,false);
 const id=state.selectedId;
 await dialog.dispatch({action:'edit',values:{host:'127.0.0.2'}});
 await dialog.dispatch({action:'cancel'});
 assert.equal(saved.get(id).profile.host,'localhost');
 const reopened=createDataSourceDialogSession(mysql,{jdbcAdapter:jdbc,selectedId:id});
 assert.equal(reopened.snapshot().selected.profile.name,'Local PostgreSQL');
 assert.equal(reopened.snapshot().selected.profile.host,'localhost');
 assert.deepEqual(calls.map(row=>row[0]),['test','save']);
});

test('PostgreSQL central dialog forwards Forever only to its credential adapter and rejects unsupported fields',async()=>{
 const saved=[],profiles=new Map();
 const jdbc={list:()=>[...profiles.values()],normalize:profile=>profile,async test(){throw Error('No server');},
  async save(request){saved.push(request);const row={id:request.profile.id,profile:request.profile,revision:1,
   engine:'postgresql',hasSavedPassword:request.rememberPassword};profiles.set(row.id,row);return row;},async remove(){}};
 const dialog=createDataSourceDialogSession(manager(),{jdbcAdapter:jdbc,engine:'PostgreSQL'});
 await assert.rejects(dialog.dispatch({action:'edit',values:{group:'hidden'}}),/unsupported/);
 await dialog.dispatch({action:'passwordPolicy',value:'forever'});
 let state=await dialog.dispatch({action:'apply',credentialsById:{[dialog.snapshot().selectedId]:{password:'secret-value'}}});
 assert.equal(state.problem,null);
 assert.equal(saved.length,1);
 assert.equal(saved[0].rememberPassword,true);
 assert.equal(saved[0].verify,true);
 assert.equal(saved[0].password,'secret-value');
 assert.equal(state.selected.passwordPolicy,'forever');
 assert.doesNotMatch(JSON.stringify(state),/secret-value/);
});

test('PostgreSQL URL only synchronizes the endpoint across Test, Apply, reopen, and Cancel',async()=>{
 const saved=new Map(),calls=[];
 const jdbc={
  list:()=>[...saved.values()].map(row=>structuredClone(row)),
  normalize(profile){return postgresqlRoute({host:profile.host,port:profile.port,database:profile.database,
   schema:profile.schema,tls:profile.postgresqlTls,ca:profile.ca||undefined,
   connectionType:profile.connectionType,jdbcUrl:profile.connectionType==='url-only'?profile.jdbcUrl:undefined});},
  async test({profile,password}){calls.push({kind:'test',route:this.normalize(profile),password});
   return{database:profile.database,serverVersion:'offline-fixture'};},
  async save({profile,expectedRevision}){calls.push({kind:'save',route:this.normalize(profile)});
   const row={id:profile.id,profile:structuredClone(profile),revision:(expectedRevision||0)+1,
    engine:'postgresql',hasSavedPassword:false};saved.set(row.id,row);return row;},
  async remove({id}){saved.delete(id);return{removed:true};}
 };
 const dialog=createDataSourceDialogSession(manager(),{jdbcAdapter:jdbc,engine:'PostgreSQL'});
 let state=dialog.snapshot();
 assert.equal(state.selected.profile.connectionType,'default');
 assert.equal(state.selected.profile.name,'postgres@localhost');
 assert.equal(state.selected.profile.host,'localhost');
 assert.equal(state.selected.profile.jdbcUrl,'jdbc:postgresql://localhost:5432/postgres');
 await dialog.dispatch({action:'edit',values:{name:'Reports',user:'reader',jar:'C:\\driver.jar'}});
 state=await dialog.dispatch({action:'edit',values:{connectionType:'url-only'}});
 assert.equal(state.selected.profile.jdbcUrl,'jdbc:postgresql://localhost:5432/postgres');
 state=await dialog.dispatch({action:'edit',values:{jdbcUrl:'jdbc:postgresql://127.0.0.1:5433/reports'}});
 assert.equal(state.selected.profile.host,'127.0.0.1');
 assert.equal(state.selected.profile.port,5433);
 assert.equal(state.selected.profile.database,'reports');
 await assert.rejects(dialog.dispatch({action:'edit',values:{port:5434}}),/Edit the PostgreSQL JDBC URL/);
 await assert.rejects(dialog.dispatch({action:'edit',values:{jdbcUrl:
  'jdbc:postgresql://127.0.0.1:5433/reports?password=secret'}}),error=>/Remove the option password/.test(error.message)&&!error.message.includes('secret'));
 state=await dialog.dispatch({action:'test',password:'temporary-secret'});
 assert.equal(state.selected.test.ok,true);
 assert.equal(saved.size,0);
 assert.equal(calls[0].route.connectionType,'url-only');
 assert.equal(calls[0].route.port,5433);
 assert.doesNotMatch(JSON.stringify(state),/temporary-secret/);
 state=await dialog.dispatch({action:'apply'});
 assert.equal(calls[1].kind,'save');
 assert.equal(calls[1].route.jdbcUrl,'jdbc:postgresql://127.0.0.1:5433/reports');
 const id=state.selectedId;
 const reopened=createDataSourceDialogSession(manager(),{jdbcAdapter:jdbc,selectedId:id});
 assert.equal(reopened.snapshot().selected.profile.connectionType,'url-only');
 assert.equal(reopened.snapshot().selected.profile.jdbcUrl,'jdbc:postgresql://127.0.0.1:5433/reports');
 await reopened.dispatch({action:'edit',values:{connectionType:'default'}});
 state=await reopened.dispatch({action:'edit',values:{port:5435}});
 assert.equal(state.selected.profile.jdbcUrl,'jdbc:postgresql://127.0.0.1:5435/reports');
 await reopened.dispatch({action:'cancel'});
 assert.equal(saved.get(id).profile.connectionType,'url-only');
 assert.equal(saved.get(id).profile.jdbcUrl,'jdbc:postgresql://127.0.0.1:5433/reports');
});

test('trust loss blocks every write and Test; stale edits retain a visible problem',async()=>{
 let trusted=true;
 const saved={id:base().id,profile:base(),revision:1,hasSavedPassword:false};
 const profiles=manager([saved]);
 const dialog=createDataSourceDialogSession(profiles,{selectedId:saved.id,isTrusted:()=>trusted});
 trusted=false;
 assert.equal(dialog.snapshot().restricted,true);
 await assert.rejects(dialog.dispatch({action:'edit',values:{name:'No'}}),/Trust/);
 await assert.rejects(dialog.dispatch({action:'test'}),/Trust/);
 trusted=true;
 await dialog.dispatch({action:'edit',values:{name:'Changed'}});
 profiles.list()[0].revision=10; // Manager returns copies; simulate drift through a second save.
 await profiles.save({profile:base(),expectedRevision:1,rememberPassword:false,verify:false});
 const state=await dialog.dispatch({action:'apply'});
 assert.match(state.problem.message,/changed since this dialog opened/);
 assert.equal(state.selected.profile.name,'Changed');
});

test('profile patches reject identity, credentials, and prototype fields',async()=>{
 const dialog=createDataSourceDialogSession(manager(),{engine:'mysql'});
 await assert.rejects(dialog.dispatch({action:'edit',values:{password:'leak'}}),/unsupported/);
 await assert.rejects(dialog.dispatch({action:'edit',values:{id:'different'}}),/unsupported/);
 await assert.rejects(dialog.dispatch({action:'edit',values:JSON.parse('{"__proto__":{"polluted":true}}')}),/unsupported/);
 assert.equal({}.polluted,undefined);
});

test('a mid-batch failure reports the already applied count and leaves remaining draft visible',async()=>{
 const profiles=manager(),dialog=createDataSourceDialogSession(profiles);
 const first=(await dialog.dispatch({action:'add',provider:'MySQL'})).selectedId;
 await dialog.dispatch({action:'edit',values:{name:'First',user:'dev',database:'one'}});
 const second=(await dialog.dispatch({action:'add',provider:'MariaDB'})).selectedId;
 await dialog.dispatch({action:'edit',values:{name:'Second',user:'dev',database:'two'}});
 profiles.failOnSaveName='Second';
 let state=await dialog.dispatch({action:'apply'});
 assert.deepEqual(state.lastApply,{attempted:2,applied:1,partial:true,failed:true});
 assert.match(state.problem.message,/Could not save/);
 assert.equal(profiles.list().length,1);
 assert.equal(state.dataSources.some(row=>row.id===first),true);
 assert.equal(state.dataSources.some(row=>row.id===second&&row.dirty),true);
 assert.deepEqual(await dialog.dispatch({action:'cancel'}),{closed:true,applied:true});
 assert.equal(profiles.list().length,1);
});

test('extension command bridge opens, mutates, applies, and closes one dialog session',async()=>{
 const commands=new Map(),state=new Map();
 let extraSources=0;
 let clipboardText='<not-a-data-source/>';
 const noOp=()=>({dispose(){}});
 const vscode={workspace:{isTrusted:true},env:{clipboard:{readText:async()=>clipboardText}},
  EventEmitter:class{event=noOp;fire(){}dispose(){}},
  TreeItemCollapsibleState:{Expanded:2,Collapsed:1,None:0},
  commands:{registerCommand(id,handler){commands.set(id,handler);return noOp();},
   executeCommand(id,...args){return commands.get(id)?.(...args);}},
  window:{registerTreeDataProvider:noOp,showErrorMessage(message){assert.fail(message);}}
 };
 const context={subscriptions:[],workspaceState:{get:(key,fallback)=>state.get(key)??fallback,
  async update(key,value){state.set(key,structuredClone(value));}},
  secrets:{async get(){},async store(){assert.fail('Never saved a password.');},async delete(){}}};
 const database={connectMysql(){assert.fail('Apply opened a socket.');},
  disconnectMysql(){},activeConnectionProfile:()=>null,onDidChangeDatabase:noOp};
 const jdbc={dialogDriverAdapter:{list:()=>[],normalize(){},async test(){},async save(){}},
  dialogSourceAdapter:{list:()=>Array.from({length:extraSources},(_,index)=>({id:'jdbc-'+index})),normalize(){},async test(){},async save(){},async open(){}}};
 const api=registerConnectionProfiles(context,vscode,{database,jdbc});
 try{
  const home=await vscode.commands.executeCommand('rocketbrain.connections.homeState');
  assert.equal(api.savedSourceCount(),0);
  assert.equal(home.providers.find(row=>row.name==='TiDB').available,true);
  assert.equal(home.providers.find(row=>row.name==='TiDB').rocketbrainDialogStatus,'user-jdbc-entry');
  assert.equal(home.providers.find(row=>row.name==='Snowflake').available,false);
  const basic=await vscode.commands.executeCommand('rocketbrain.connections.dialogOpen',{engine:'TiDB'});
  assert.equal(basic.section,'Drivers');
  assert.equal(basic.problem,null);
  await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
   {sessionId:basic.sessionId,action:'cancel'});
  await assert.rejects(vscode.commands.executeCommand('rocketbrain.connections.dialogOpen',
   {importFromClipboard:true}),/Copy a DataGrip data source XML snippet/);
  assert.equal(api.list().length,0);
  clipboardText='<data-source source="LOCAL" name="Imported" ' +
   'uuid="00000000-0000-4000-8000-000000000143"><driver-ref>mysql.8</driver-ref>' +
   '<jdbc-url>jdbc:mysql://localhost:3306/app</jdbc-url><user-name>dev</user-name></data-source>';
  const preview=await vscode.commands.executeCommand('rocketbrain.connections.dialogOpen',
   {importFromClipboard:true});
  assert.equal(preview.clipboardImport,true);
  assert.equal(preview.selected.profile.name,'Imported');
  assert.equal(preview.selected.hasSavedPassword,false);
  assert.equal(api.list().length,0);
  await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
   {sessionId:preview.sessionId,action:'cancel'});
  assert.equal(api.list().length,0);
  const opened=await vscode.commands.executeCommand('rocketbrain.connections.dialogOpen',{engine:'mysql'});
  assert.equal(typeof opened.sessionId,'string');
  const id=opened.selectedId;
  await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
   {sessionId:opened.sessionId,action:'edit',values:{name:'Command source',user:'dev',database:'app'}});
  await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
   {sessionId:opened.sessionId,action:'passwordPolicy',value:'never'});
  const applied=await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
   {sessionId:opened.sessionId,action:'apply'});
  assert.equal(applied.dataSources.length,1);
  assert.equal(applied.appliedChanges,1);
  assert.equal(api.list()[0].profile.name,'Command source');
  assert.equal(api.savedSourceCount(),1);
  extraSources=1;
  assert.equal(api.savedSourceCount(),2,'a second provider source disqualifies the plain object title');
  const closed=await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
   {sessionId:opened.sessionId,action:'cancel'});
  assert.deepEqual(closed,{closed:true,applied:true});
 }finally{await api.dispose();}
});

test('new data source OK closes while automatic console editor is still opening',async()=>{
 const commands=new Map(),state=new Map(),secrets=new Map();
 const noOp=()=>({dispose(){}});
 let consoleRequests=0,connected=0;
 const vscode={workspace:{isTrusted:true},
  EventEmitter:class{event=noOp;fire(){}dispose(){}},
  TreeItemCollapsibleState:{Expanded:2,Collapsed:1,None:0},
  commands:{registerCommand(id,handler){commands.set(id,handler);return noOp();},
   executeCommand(id,...args){
    if(id==='rocketbrain.db.files.newConsole'){
     consoleRequests++;
     assert.equal(typeof args[0]?.profileId,'string');
     return new Promise(()=>{}); // Main editor cannot finish until the modal closes.
    }
    return commands.get(id)?.(...args);
   }},
  window:{registerTreeDataProvider:noOp,createTreeView:()=>({
   visible:false,activeItem:null,onDidChangeActiveItem:noOp,
   onDidChangeSelection:noOp,onDidChangeVisibility:noOp,dispose(){}}),
   showErrorMessage(message){assert.fail(message);},
   showWarningMessage(message){assert.fail(message);}}
 };
 const context={subscriptions:[],workspaceState:{get:(key,fallback)=>state.get(key)??fallback,
  async update(key,value){state.set(key,structuredClone(value));}},
  secrets:{async get(key){return secrets.get(key);},async store(key,value){secrets.set(key,value);},
   async delete(key){secrets.delete(key);}}};
 const database={async connectMysql(){connected++;},disconnectMysql(){},
  activeConnectionProfile:()=>null,onDidChangeDatabase:noOp,refreshDatabaseExplorer(){}};
 const createService=()=>({
  async metadata(){return {database:'app',tables:[],views:[]};},
  async _metadataQuery(sql){
   if(sql.startsWith('SELECT VERSION()'))return {rows:[['11.4.8-MariaDB','app','dev@localhost']]};
   if(sql.startsWith('SHOW SESSION STATUS'))return {rows:[['Ssl_cipher','']]};
   assert.fail('Unexpected verification query: '+sql);
  },
  async dispose(){}
 });
 const api=registerConnectionProfiles(context,vscode,{database,desktop:true,
  getMode:()=> 'datagrip',createService});
 try{
  const opened=await vscode.commands.executeCommand('rocketbrain.connections.dialogOpen',{engine:'mysql'});
  await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
   {sessionId:opened.sessionId,action:'edit',values:{name:'Owned test',host:'127.0.0.1',
    port:3306,user:'dev',database:'app'}});
  await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
   {sessionId:opened.sessionId,action:'passwordPolicy',value:'forever'});
  const outcome=await Promise.race([
   vscode.commands.executeCommand('rocketbrain.connections.dialogAction',{
    sessionId:opened.sessionId,action:'ok',
    credentialsById:{[opened.selectedId]:{password:'test-password'}}}),
   new Promise((_,reject)=>setTimeout(()=>reject(Error('dialog waited for console editor')),1000))
  ]);
  assert.deepEqual(outcome,{closed:true,applied:true,
   autoConsoleProfileIds:[opened.selectedId]});
  await Promise.resolve();
  assert.equal(connected,1);
  assert.equal(consoleRequests,0,'the main workbench must open the console after closing the modal');
 }finally{await api.dispose();}
});

test('Explorer Connect and Test wait for the DataGrip project trust decision',async()=>{
 const commands=new Map(),state=new Map([
  ['rocketbrain.database.profiles.v1',[{profile:base(),revision:1,rememberPassword:false}]]
 ]);
 const calls=[],answers=['safe-mode','trusted'];
 const noOp=()=>({dispose(){}});
 const folder={uri:{scheme:'file',fsPath:'C:\\owned\\project',path:'C:\\owned\\project'}};
 const view={visible:true,activeItem:null,onDidChangeActiveItem:noOp,onDidChangeVisibility:noOp,dispose(){}};
 const vscode={workspace:{isTrusted:false,workspaceFolders:[folder]},
  EventEmitter:class{event=noOp;fire(){}dispose(){}},
  TreeItemCollapsibleState:{Expanded:2,Collapsed:1,None:0},
  commands:{registerCommand(id,handler){commands.set(id,handler);return noOp();},
   async executeCommand(id,...args){
    if(id==='setContext')return;
    if(id==='rocketbrain.desktop.projectTrustDialog'){
     assert.deepEqual(args[0],{path:folder.uri.fsPath,purpose:'database'});
     const status=answers.shift();calls.push(['trust',status]);
     if(status==='trusted')vscode.workspace.isTrusted=true;
     return {status,path:folder.uri.fsPath};
    }
    return commands.get(id)?.(...args);
   }},
  window:{registerTreeDataProvider:noOp,createTreeView:()=>view,
   async showInputBox(){calls.push(['password']);return 'temporary';},
   async showInformationMessage(){calls.push(['verified']);},
   showErrorMessage(message){assert.fail(message);}}
 };
 const context={subscriptions:[],workspaceState:{get:(key,fallback)=>state.get(key)??fallback,
  async update(key,value){state.set(key,structuredClone(value));}},
  secrets:{async get(){},async store(){},async delete(){}}};
 const database={async connectMysql(config){calls.push(['connect',config.id]);},
  disconnectMysql(){},activeConnectionProfile:()=>null,onDidChangeDatabase:noOp};
 const createService=()=>({
  async metadata(){return {database:'app',tables:[],views:[]};},
  async _metadataQuery(sql){
   if(sql.startsWith('SELECT VERSION()'))return {rows:[['8.4','app','dev@localhost']]};
   if(sql.startsWith('SHOW SESSION STATUS'))return {rows:[['Ssl_cipher','']]};
   if(sql.startsWith('SELECT SCHEMA_NAME'))return {rows:[['app']]};
   assert.fail('Unexpected verification query: '+sql);
  },
  async dispose(){}
 });
 const api=registerConnectionProfiles(context,vscode,{database,desktop:true,createService});
 try{
  await vscode.commands.executeCommand('rocketbrain.connections.connect',base().id);
  assert.deepEqual(calls,[['trust','safe-mode']]);
  await vscode.commands.executeCommand('rocketbrain.connections.connect',base().id);
  assert.deepEqual(calls.slice(0,3),[['trust','safe-mode'],['trust','trusted'],['password']]);
  assert.equal(calls.filter(row=>row[0]==='connect').length,1);
  await vscode.commands.executeCommand('rocketbrain.connections.test',base().id);
  assert.equal(calls.filter(row=>row[0]==='trust').length,2);
  assert.equal(calls.filter(row=>row[0]==='verified').length,1);
 }finally{await api.dispose();}
});

test('Desktop Explorer Add, Edit, and Ctrl+D route to central drafts while legacy Duplicate remains direct',async()=>{
 const commands=new Map(),dialogCalls=[],settings=new Map([
  ['rocketbrain.database.profiles.v1',[{profile:base(),revision:1,rememberPassword:false}]]
 ]);
 const noOp=()=>({dispose(){}});
 const view={visible:true,activeItem:{kind:'profile',profileId:base().id,id:'profile-row'},
  onDidChangeActiveItem:noOp,onDidChangeVisibility:noOp,dispose(){}};
 const vscode={workspace:{isTrusted:true},EventEmitter:class{event=noOp;fire(){}dispose(){}},ViewColumn:{Active:1},
  TreeItemCollapsibleState:{Expanded:2,Collapsed:1,None:0},
  commands:{registerCommand(id,handler){commands.set(id,handler);return noOp();},
   executeCommand(id,...args){
    if(id==='setContext')return;
    if(id==='rocketbrain.desktop.dataSourcesDialog'){dialogCalls.push(args[0]);return {opened:true};}
    return commands.get(id)?.(...args);
   }},
  window:{createTreeView:()=>view,
   createWebviewPanel:()=>({webview:{html:'',onDidReceiveMessage:noOp},onDidDispose:noOp,dispose(){}}),
   showErrorMessage(message){assert.fail(message);}}
 };
 const context={subscriptions:[],workspaceState:{get:(key,fallback)=>settings.get(key)??fallback,
  async update(key,value){settings.set(key,structuredClone(value));}},
  secrets:{async get(){},async store(){},async delete(){}}};
 const database={connectMysql(){},disconnectMysql(){},activeConnectionProfile:()=>null,
  onDidChangeDatabase:noOp,selectedDatabaseProfileId:()=>base().id};
 const api=registerConnectionProfiles(context,vscode,{database,desktop:true});
 try{
  await vscode.commands.executeCommand('rocketbrain.connections.add','mysql');
  await vscode.commands.executeCommand('rocketbrain.connections.edit',base().id);
  await vscode.commands.executeCommand('rocketbrain.connections.editSelectedSource');
  await vscode.commands.executeCommand('rocketbrain.connections.duplicateSelectedSource');
  assert.equal(api.list().length,1);
  await vscode.commands.executeCommand('rocketbrain.connections.duplicate',base().id);
  assert.equal(api.list().length,2);
  assert.notEqual(api.list()[0].id,api.list()[1].id);
  assert.deepEqual(dialogCalls,[{startAdd:true,engine:'mysql'},
   {selectedId:base().id},{selectedId:base().id},
   {selectedId:base().id,startDuplicate:true}]);
 }finally{await api.dispose();}
});
