'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createDataSourceTemplates}=require('../src/db/data-source-templates');
const {createDataSourceDialogSession}=require('../src/db/data-source-dialog-session');

const profile=()=>({id:'11111111-1111-4111-8111-111111111111',name:'Production',provider:'mysql',
 host:'mysql.example.test',port:3306,user:'operator',database:'app',group:'Secret group',
 comment:'Do not publish',tls:{mode:'disabled'},ssh:null,
 sessionLifecycle:{initialSql:'SET @private = 1'},writeProtection:{readOnly:true}});
function state(){
 const values=new Map();
 return {values,get:(key,fallback)=>structuredClone(values.get(key)??fallback),
  async update(key,value){values.set(key,structuredClone(value));}};
}
function manager(){
 const rows=new Map([[profile().id,{id:profile().id,profile:profile(),revision:1,
  hasSavedPassword:true,passwordPolicy:'forever'}]]);
 return {list:()=>structuredClone([...rows.values()]),async test(){throw Error('No socket expected.');},
  async save({profile:next,passwordPolicy,rememberPassword}){
   const prior=rows.get(next.id);const result={id:next.id,profile:structuredClone(next),
    revision:(prior?.revision||0)+1,hasSavedPassword:rememberPassword===true,passwordPolicy};
   rows.set(next.id,result);return structuredClone(result);
  },async remove({id}){rows.delete(id);}};
}

test('local data source templates persist General fields without users, passwords or non-General settings',async()=>{
 const backing=state(),templates=createDataSourceTemplates({state:backing});
 const prepared=templates.prepare({name:'Reusable MySQL',engine:'mysql',profile:profile()});
 assert.deepEqual(prepared.profile,{provider:'mysql',host:'mysql.example.test',port:3306,
  database:'app'});
 await templates.save({template:prepared});
 const reopened=createDataSourceTemplates({state:backing});
 assert.equal(reopened.list()[0].name,'Reusable MySQL');
 const persisted=JSON.stringify([...backing.values.values()]);
 assert.equal(persisted.includes('operator'),false);
 assert.equal(persisted.includes('Secret group'),false);
 assert.equal(persisted.includes('Do not publish'),false);
 assert.equal(persisted.includes('private'),false);
 await assert.rejects(templates.save({template:templates.prepare({name:'reusable mysql',engine:'mysql',
  profile:profile()})}),/distinct/i);
});

test('template URL credentials are rejected before persistence',()=>{
 const templates=createDataSourceTemplates({state:state()});
 for(const jdbcUrl of ['jdbc:mysql://operator:private@mysql.example.test/app',
  'jdbc:mysql://mysql.example.test/app?password=private',
  'jdbc:mysql://mysql.example.test/app;user=operator']){
  assert.throws(()=>templates.prepare({name:'Unsafe',engine:'mysql',
   profile:{...profile(),connectionType:'url-only',jdbcUrl}}),/username and password/);
 }
 assert.throws(()=>templates.prepare({name:'Unsafe Oracle',engine:'custom-jdbc',
  profile:{driverId:'driver',jdbcUrl:'jdbc:oracle:thin:scott/tiger@db.example.test:1521:ORCL',
   user:'operator'}}),/username and password/);
});

test('Advanced driver location is copied while User and unrelated tabs stay empty',()=>{
 const templates=createDataSourceTemplates({state:state()});
 const prepared=templates.prepare({name:'PostgreSQL template',engine:'postgresql',profile:{
  host:'pg.example.test',port:5432,database:'reporting',jar:'D:/drivers/postgresql.jar',
  user:'private-user',schema:'private_schema',postgresqlTls:'verify-full',ca:'D:/private/ca.pem'}});
 assert.deepEqual(prepared.profile,{host:'pg.example.test',port:5432,database:'reporting',
  jar:'D:/drivers/postgresql.jar'});
});

test('General No auth is reusable without copying external authentication references',()=>{
 const templates=createDataSourceTemplates({state:state()});
 const noAuth=templates.prepare({name:'Local no auth',engine:'mariadb',profile:{
  ...profile(),provider:'mariadb',auth:{kind:'password-free'}}});
 assert.deepEqual(noAuth.profile.auth,{kind:'password-free'});
 const external=templates.prepare({name:'External auth',engine:'mysql',profile:{
  ...profile(),auth:{kind:'openbao-kv2',origin:'https://bao.example.test',path:'private'}}});
 assert.equal(external.profile.auth,undefined);
});

test('template dialog creates a draft, Cancel discards it, Apply persists it, and reuse starts without credentials',async()=>{
 const backing=state(),templates=createDataSourceTemplates({state:backing}),profiles=manager();
 const first=createDataSourceDialogSession(profiles,{selectedId:profile().id,templateAdapter:templates});
 let view=await first.dispatch({action:'templateSave',name:'Reusable MySQL'});
 assert.equal(view.section,'Data Source Templates');
 assert.equal(view.templates.length,1);
 assert.equal(view.selectedTemplate.profile.user,undefined);
 assert.equal(view.actions.test,false);
 assert.equal(templates.list().length,0);
 await first.dispatch({action:'cancel'});
 assert.equal(templates.list().length,0);

 const second=createDataSourceDialogSession(profiles,{selectedId:profile().id,templateAdapter:templates});
 await second.dispatch({action:'templateSave',name:'Reusable MySQL'});
 view=await second.dispatch({action:'apply'});
 assert.equal(view.problem,null);
 assert.equal(templates.list().length,1);
 await second.dispatch({action:'cancel'});

 const third=createDataSourceDialogSession(profiles,{selectedId:profile().id,templateAdapter:templates});
 view=await third.dispatch({action:'section',value:'Data Source Templates'});
 assert.equal(view.selectedTemplate.name,'Reusable MySQL');
 view=await third.dispatch({action:'templateCreateSource'});
 assert.equal(view.section,'Data Sources');
 assert.equal(view.selected.profile.host,'mysql.example.test');
 assert.equal(view.selected.profile.database,'app');
 assert.equal(view.selected.profile.user,'');
 assert.equal(view.selected.passwordPolicy,'never');
 assert.equal(view.selected.hasSavedPassword,false);
 assert.notEqual(view.selectedId,profile().id);
 await third.dispatch({action:'edit',values:{user:'new-user'}});
 view=await third.dispatch({action:'apply'});
 assert.equal(view.problem,null);
 assert.equal(profiles.list().length,2);
 assert.equal(profiles.list().find(row=>row.id===view.selectedId).profile.user,'new-user');
 assert.equal(profiles.list().find(row=>row.id===view.selectedId).hasSavedPassword,false);
});

test('template deletion waits for Apply and rejects stale revisions',async()=>{
 const backing=state(),templates=createDataSourceTemplates({state:backing}),profiles=manager();
 await templates.save({template:templates.prepare({name:'Reusable MySQL',engine:'mysql',profile:profile()})});
 const first=createDataSourceDialogSession(profiles,{selectedId:profile().id,templateAdapter:templates});
 await first.dispatch({action:'section',value:'Data Source Templates'});
 await first.dispatch({action:'templateRemove'});
 assert.equal(templates.list().length,1);
 await first.dispatch({action:'cancel'});
 assert.equal(templates.list().length,1);

 const stale=createDataSourceDialogSession(profiles,{selectedId:profile().id,templateAdapter:templates});
 await stale.dispatch({action:'section',value:'Data Source Templates'});
 await stale.dispatch({action:'templateRemove'});
 const current=templates.list()[0];
 await templates.save({template:current,expectedRevision:current.revision});
 const refused=await stale.dispatch({action:'apply'});
 assert.equal(refused.lastApply.failed,true);
 assert.equal(templates.list().length,1);
});

test('a MariaDB named-pipe template restores local transport without a TCP baseline',async()=>{
 const templates=createDataSourceTemplates({state:state()}),profiles=manager();
 await templates.save({template:templates.prepare({name:'Local MariaDB',engine:'mariadb',profile:{
  provider:'mariadb',connectionType:'unix-socket',transport:{kind:'named-pipe',
   address:'\\\\.\\pipe\\MariaDB'},database:'app',user:'operator',auth:{kind:'password-free'}}})});
 const dialog=createDataSourceDialogSession(profiles,{templateAdapter:templates});
 await dialog.dispatch({action:'section',value:'Data Source Templates'});
 const draft=await dialog.dispatch({action:'templateCreateSource'});
 assert.equal(draft.selected.profile.host,undefined);
 assert.equal(draft.selected.profile.port,undefined);
 assert.equal(draft.selected.profile.authMode,'no-auth');
 await dialog.dispatch({action:'edit',values:{user:'local-user'}});
 const applied=await dialog.dispatch({action:'apply'});
 assert.equal(applied.problem,null);
 assert.equal(profiles.list().find(row=>row.id===draft.selectedId).profile.transport.kind,'named-pipe');
});

test('a SQLite template does not add a User field that its adapter cannot save',async()=>{
 const templates=createDataSourceTemplates({state:state()}),profiles=manager(),sqliteSaved=[];
 await templates.save({template:templates.prepare({name:'Read-only SQLite',engine:'sqlite',profile:{
  id:'22222222-2222-4222-8222-222222222222',name:'Source',file:'D:/db/report.sqlite',
  connectionType:'default'}})});
 const sqliteAdapter={list:()=>sqliteSaved,normalize(value){
  assert.equal(Object.hasOwn(value,'user'),false);return value;
 },async save({profile:next}){sqliteSaved.push({id:next.id,profile:next,revision:'r1'});
  return {id:next.id};},async remove(){}};
 const dialog=createDataSourceDialogSession(profiles,{templateAdapter:templates,sqliteAdapter});
 await dialog.dispatch({action:'section',value:'Data Source Templates'});
 const draft=await dialog.dispatch({action:'templateCreateSource'});
 assert.equal(Object.hasOwn(draft.selected.profile,'user'),false);
 const applied=await dialog.dispatch({action:'apply'});
 assert.equal(applied.problem,null);
 assert.equal(sqliteSaved.length,1);
});
