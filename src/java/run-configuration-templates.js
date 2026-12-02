'use strict';

const crypto=require('node:crypto');
const path=require('node:path');
const {fileURLToPath}=require('node:url');

const STORAGE_KEY='rocketbrain.java.runDialog.templates.v1';
const TYPES=new Set(['junit','testng','maven','gradle']);
const TEST_KINDS=new Set(['all','package','class','method']);
const JAVA_NAME=/^(?:[\p{L}_$][\p{L}\p{N}_$]*\.)*[\p{L}_$][\p{L}\p{N}_$]*(?:\$[\p{L}_$][\p{L}\p{N}_$]*)*$/u;
const METHOD_NAME=/^[\p{L}_$][\p{L}\p{N}_$]*$/u;
const MAX_CONFIGURATIONS=30;
const sameWorkspace=(uri,location)=>{
  try{
    const normalize=value=>process.platform==='win32'?path.resolve(value).toLocaleLowerCase('en-US'):path.resolve(value);
    return normalize(fileURLToPath(uri))===normalize(location);
  }
  catch{return false;}
};
const fail=message=>{throw Object.assign(Error(message),{code:'ROCKETBRAIN_RUN_CONFIG_DIALOG'});};

function createRunConfigurationTemplates(workspaceState,workbench,testingProvider,isTrusted=()=>true) {
  if(!workspaceState?.get || !workspaceState?.update)throw Error('Workspace run configuration storage is unavailable.');
  const projects=()=>workbench.getSnapshot().projects || [];
  const list=()=>{
    const saved=workspaceState.get(STORAGE_KEY,[]);
    return Array.isArray(saved)?structuredClone(saved.filter(row=>row && TYPES.has(row.type) &&
      typeof row.id==='string' && typeof row.name==='string' && typeof row.projectUri==='string').slice(0,MAX_CONFIGURATIONS)):[];
  };
  const get=id=>list().find(row=>row.id===id);
  function validate(value) {
    if(!TYPES.has(value?.type))fail('Choose a supported Java run configuration template.');
    if(typeof value.name!=='string'||!value.name.trim()||value.name.length>120||/[\0\r\n]/.test(value.name))
      fail('Give the run configuration a short name.');
    const project=projects().find(item=>item.uri===value.projectUri);
    if(!project)fail('Choose a currently imported Java project.');
    if(value.type==='maven'||value.type==='gradle'){
      if(project.tool!==value.type)fail(`Choose an imported ${value.type} project.`);
      if(typeof value.taskName!=='string'||!value.taskName||value.taskName.length>256||/[\0\r\n]/.test(value.taskName))
        fail('Choose an observed build goal or task.');
    }else{
      if(project.buildOnly)fail('Choose a Java project with test sources.');
      if(!TEST_KINDS.has(value.testKind))fail('Choose a supported test kind.');
      if(value.testKind==='package' && !JAVA_NAME.test(value.packageName||''))
        fail('Enter a Java package name.');
      if(['class','method'].includes(value.testKind)&&!JAVA_NAME.test(value.className||''))
        fail('Enter a fully qualified test class.');
      if(value.testKind==='method'&&!METHOD_NAME.test(value.methodName||''))
        fail('Enter a test method name.');
    }
    return project;
  }
  async function save(value,originalId) {
    if(!isTrusted())fail('Trust this workspace before saving run configurations.');
    validate(value);
    const saved=list(),index=originalId?saved.findIndex(item=>item.id===originalId):-1;
    if(originalId && index<0)fail('The saved run configuration no longer exists.');
    if(index<0 && saved.length>=MAX_CONFIGURATIONS)fail('Store at most 30 test and build run configurations.');
    if(index>=0 && saved[index].type!==value.type)fail('The run configuration type changed. Reopen the dialog.');
    const id=originalId||crypto.randomUUID();
    const row=['junit','testng'].includes(value.type)?{
      id,type:value.type,name:value.name.trim(),projectUri:value.projectUri,
      testKind:value.testKind,className:value.className||'',methodName:value.methodName||'',
      packageName:value.packageName||''
    }:{id,type:value.type,name:value.name.trim(),projectUri:value.projectUri,taskName:value.taskName};
    if(index>=0)saved[index]=row;else saved.push(row);
    await workspaceState.update(STORAGE_KEY,saved);
    return structuredClone(row);
  }
  async function remove(id) {
    if(!isTrusted())fail('Trust this workspace before removing run configurations.');
    const saved=list(),index=saved.findIndex(item=>item.id===id);
    if(index<0)fail('The saved run configuration no longer exists.');
    saved.splice(index,1);
    await workspaceState.update(STORAGE_KEY,saved);
  }
  async function discoverTasks(projectUri) {
    if(!isTrusted())fail('Trust this workspace before discovering build tasks.');
    const project=projects().find(item=>item.uri===projectUri);
    if(!project||!['maven','gradle'].includes(project.tool))fail('Choose an imported Maven or Gradle project.');
    return workbench.discoverTasks({projectUri,allowProjectExecution:true});
  }
  async function run(id,{debug=false}={}) {
    if(!isTrusted())fail('Trust this workspace before running Java project code.');
    const value=get(id);
    if(!value)fail('The saved run configuration no longer exists.');
    validate(value);
    if(['maven','gradle'].includes(value.type)){
      if(debug)fail('Build script debugging is unavailable in this run configuration.');
      const tasks=await discoverTasks(value.projectUri);
      if(!isTrusted()||JSON.stringify(get(id))!==JSON.stringify(value))fail('The saved build configuration changed before execution.');
      const task=tasks.find(item=>item.name===value.taskName && item.tool===value.type && item.projectUri===value.projectUri);
      if(!task)fail('The saved goal or task is no longer in the discovered project. Review the configuration.');
      const result=await workbench.runTask({projectUri:value.projectUri,taskId:task.id,allowProjectExecution:true});
      return {configurationId:id,debug:false,state:result.state};
    }
    const testing=testingProvider?.();
    if(!testing?.snapshot||!testing?.run)fail('The Java test engine is unavailable.');
    if(testing.snapshot().state!=='ready')await testing.discover();
    if(!isTrusted()||JSON.stringify(get(id))!==JSON.stringify(value))fail('The saved test configuration changed before execution.');
    const snapshot=testing.snapshot();
    if(snapshot.state!=='ready')fail('Refresh Java test discovery before running this configuration.');
    const projectIds=new Set(snapshot.projects.filter(item=>item.framework===value.type &&
      sameWorkspace(value.projectUri,item.workspace)).map(item=>item.id));
    if(!projectIds.size)fail('No discovered test project matches this configuration and framework.');
    const matches=(snapshot.tests||[]).filter(item=>projectIds.has(item.projectId) && typeof item.nativeId==='string' &&
      (value.testKind==='all'||value.testKind==='package' &&
        item.className?.startsWith(value.packageName+'.')||
      value.testKind==='class' && item.className===value.className||
      value.testKind==='method' && item.className===value.className && item.methodName===value.methodName));
    const ids=new Set(matches.map(item=>item.id));
    const targets=matches.filter(item=>!ids.has(item.parentId)).map(item=>item.nativeId);
    if(!targets.length)fail('No discovered Java tests match this configuration. Review its test kind and target.');
    const result=await testing.run({includeIds:[...new Set(targets)],debug});
    return {configurationId:id,debug,state:result?.state||'started'};
  }
  return {list,get,validate,save,remove,discoverTasks,run};
}

module.exports={createRunConfigurationTemplates,STORAGE_KEY,TYPES,TEST_KINDS};
