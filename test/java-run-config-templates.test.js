'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {createRunConfigurationDialog}=require('../src/java/run-configuration-dialog');
const {createRunConfigurationTemplates}=require('../src/java/run-configuration-templates');
const {registerRunConfigurationDialog,COMMANDS}=require('../src/java/run-configuration-dialog-vscode');

function fixture() {
  const home=path.resolve('run-config-fixture');
  const projects=['junit','testng','maven','gradle'].map((name,index)=>({
    uri:pathToFileURL(path.join(home,name)).href,name,tool:index<2?'java':name,buildOnly:false,
    jdk:'independent-jdk'}));
  const values=new Map(),taskRuns=[],testRuns=[];
  const workspaceState={get:(key,fallback)=>values.get(key)??fallback,
    update:async(key,value)=>{values.set(key,structuredClone(value));}};
  let tasks=[{id:'maven-compile',name:'compile',tool:'maven',projectUri:projects[2].uri},
    {id:'gradle-test',name:':test',tool:'gradle',projectUri:projects[3].uri}];
  const workbench={listRunConfigurations:()=>[],getSnapshot:()=>({projects}),
    saveRunConfiguration:()=>assert.fail('A test or build template must not save through Application'),
    deleteRunConfiguration:()=>assert.fail('A test or build template must not remove through Application'),
    start:()=>assert.fail('A test or build template must not start Application'),
    discoverTasks:async({projectUri,allowProjectExecution})=>{
      assert.equal(allowProjectExecution,true);return tasks.filter(item=>item.projectUri===projectUri);
    },
    runTask:async options=>{taskRuns.push(options);return {state:'succeeded'};}};
  const testProjects=[{id:'junit-tests',workspace:path.join(home,'junit'),framework:'junit'},
    {id:'testng-tests',workspace:path.join(home,'testng'),framework:'testng'}];
  let testState='ready';
  const tests=[{id:'junit-class',nativeId:'junit-native-class',projectId:'junit-tests',
    className:'demo.Cases',kind:'container'},
  {id:'junit-method',nativeId:'junit-native-method',projectId:'junit-tests',parentId:'junit-class',
    className:'demo.Cases',methodName:'selected',kind:'container'},
  {id:'testng-method',nativeId:'testng-native-method',projectId:'testng-tests',
    className:'demo.NgCases',methodName:'selected',kind:'container'}];
  const testing={snapshot:()=>({state:testState,projects:testProjects,tests}),
    discover:async()=>{testState='ready';},run:async options=>{testRuns.push(options);return {state:'completed'};}};
  const additional=createRunConfigurationTemplates(workspaceState,workbench,()=>testing);
  const dialog=options=>createRunConfigurationDialog(workbench,{additional,...options});
  return {projects,workspaceState,workbench,testing,additional,dialog,taskRuns,testRuns,
    setTasks:value=>{tasks=value;},setTestState:value=>{testState=value;},tests};
}

test('JUnit and TestNG configurations save and reopen, then run only their exact discovered method',async()=>{
  const f=fixture(),first=f.dialog();
  assert.equal(first.snapshot().templates.find(row=>row.id==='junit').create,true);
  assert.equal(first.snapshot().templates.find(row=>row.id==='maven').create,true);
  await first.dispatch({action:'add',template:'junit'});
  await first.dispatch({action:'edit',values:{name:'One JUnit method',projectUri:f.projects[0].uri,
    testKind:'method',className:'demo.Cases',methodName:'selected'}});
  assert.equal(f.additional.list().length,0);
  const applied=await first.dispatch({action:'apply'});
  assert.equal(applied.problem,null);
  const saved=applied.selected.id;
  first.dispose();
  const reopened=f.dialog({selectedId:saved});
  assert.equal(reopened.snapshot().selected.methodName,'selected');
  assert.equal(reopened.snapshot().actions.debug,true);
  const started=await reopened.dispatch({action:'run',debug:true});
  assert.equal(started.started.configurationId,saved);
  assert.equal(started.started.debug,true);
  assert.deepEqual(f.testRuns,[{includeIds:['junit-native-method'],debug:true}]);
  reopened.dispose();

  const second=f.dialog();
  await second.dispatch({action:'add',template:'testng'});
  await second.dispatch({action:'edit',values:{name:'One TestNG method',projectUri:f.projects[1].uri,
    testKind:'method',className:'demo.NgCases',methodName:'selected'}});
  const ng=await second.dispatch({action:'run',debug:false});
  assert.equal(ng.started.state,'completed');
  assert.deepEqual(f.testRuns.at(-1),{includeIds:['testng-native-method'],debug:false});
  second.dispose();
});

test('test configurations rediscover stale tests and reject a missing target',async()=>{
  const f=fixture(),dialog=f.dialog();
  await dialog.dispatch({action:'add',template:'junit'});
  await dialog.dispatch({action:'edit',values:{name:'Review target',projectUri:f.projects[0].uri,
    testKind:'method',className:'demo.Cases',methodName:'missing'}});
  await dialog.dispatch({action:'apply'});
  f.setTestState('stale');
  const result=await dialog.dispatch({action:'run'});
  assert.match(result.problem.message,/No discovered Java tests match/);
  assert.equal(f.testRuns.length,0);
  dialog.dispose();
});

test('Maven and Gradle configurations run one observed task and reject removed tasks or script Debug',async()=>{
  const f=fixture();
  for(const [type,project,taskName,taskId] of [
    ['maven',f.projects[2],'compile','maven-compile'],
    ['gradle',f.projects[3],':test','gradle-test']]){
    const dialog=f.dialog();
    await dialog.dispatch({action:'add',template:type});
    const choices=await dialog.dispatch({action:'listBuildTasks'});
    assert.ok(choices.selected.buildTaskChoices.some(item=>item.name===taskName));
    await dialog.dispatch({action:'edit',values:{name:type+' task',projectUri:project.uri,taskName}});
    const applied=await dialog.dispatch({action:'apply'});
    assert.equal(applied.problem,null);
    assert.equal(applied.actions.debug,false);
    const saved=applied.selected.id;
    const result=await dialog.dispatch({action:'run',debug:false});
    assert.equal(result.started.state,'succeeded');
    assert.deepEqual(f.taskRuns.at(-1),{projectUri:project.uri,taskId,allowProjectExecution:true});
    dialog.dispose();
    await assert.rejects(f.additional.run(saved,{debug:true}),/debugging is unavailable/);
  }
  f.setTasks([]);
  await assert.rejects(f.additional.run(f.additional.list()[0].id),/no longer in the discovered project/);
});

test('Cancel discards a new template and stored edits are rejected after an external change',async()=>{
  const f=fixture(),cancelled=f.dialog();
  await cancelled.dispatch({action:'add',template:'maven'});
  await cancelled.dispatch({action:'edit',values:{name:'Discard',projectUri:f.projects[2].uri,taskName:'compile'}});
  await cancelled.dispatch({action:'cancel'});
  assert.equal(f.additional.list().length,0);
  const first=f.dialog();
  await first.dispatch({action:'add',template:'maven'});
  await first.dispatch({action:'edit',values:{name:'Original',projectUri:f.projects[2].uri,taskName:'compile'}});
  const saved=await first.dispatch({action:'apply'});
  first.dispose();
  const stale=f.dialog({selectedId:saved.selected.id});
  await stale.dispatch({action:'edit',values:{name:'Stale'}});
  await f.additional.save({...f.additional.get(saved.selected.id),name:'External'},saved.selected.id);
  const result=await stale.dispatch({action:'apply'});
  assert.match(result.problem.message,/changed/);
  assert.equal(f.additional.get(saved.selected.id).name,'External');
  stale.dispose();
});

test('run widget bridge lists, selects and launches saved test templates through their own runner',async()=>{
  const f=fixture();
  const stored=await f.additional.save({type:'junit',name:'Header test',projectUri:f.projects[0].uri,
    testKind:'method',className:'demo.Cases',methodName:'selected'});
  const commands=new Map();
  const vscode={workspace:{isTrusted:true},commands:{
    registerCommand:(id,handler)=>{commands.set(id,handler);return{dispose(){commands.delete(id);}};},
    executeCommand:async()=>undefined}};
  const bridge=registerRunConfigurationDialog(vscode,f.workbench,null,
    {workspaceState:f.workspaceState,testing:()=>f.testing});
  try{
    assert.ok(commands.get(COMMANDS.list)().some(row=>row.id===stored.id && row.type==='junit'));
    assert.deepEqual(await commands.get(COMMANDS.select)(stored.id),
      {id:stored.id,name:'Header test',type:'junit'});
    assert.equal(commands.get(COMMANDS.selected)().id,stored.id);
    const result=await commands.get(COMMANDS.run)({id:stored.id,debug:true});
    assert.equal(result.state,'completed');
    assert.deepEqual(f.testRuns.at(-1),{includeIds:['junit-native-method'],debug:true});
    await commands.get(COMMANDS.select)(null);
    assert.equal(commands.get(COMMANDS.selected)(),null);
  }finally{bridge.dispose();}
});
