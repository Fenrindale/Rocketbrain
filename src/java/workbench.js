'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url'),{isDeepStrictEqual}=require('node:util');
const M=require('./workbench-model'),{join:joinArguments}=require('./run-configuration-model'),{BuildTasks,nativeTaskRunner}=require('./workbench-tasks'),{independentJavaExecutable}=require('./debug-runtime');
const {registerMixedJvmWorkbench}=require('./mixed-jvm-vscode');
const { librariesOf, observedOutput } = require('./workbench-source-layout');
const Spring=require('./spring-launch');
const {chooseSpringLaunch}=require('./spring-launch-vscode');
const {registerSharedRuns}=require('./shared-run-vscode');
const {createRuntimeReview}=require('./module-runtimes-vscode');
const {registerMavenResolution}=require('./maven-resolution-vscode');
const {reviewProjectSelection,descriptionDigest}=require('./project-import');
const {registerSourceTarget}=require('./source-target-vscode');
const {resolveGradleImportJdk,inspectJdk}=require('./gradle-runtime-compat');
const { createRunAnything } = require('./run-anything');
const { registerBuilds, stateOf } = require('./build-window');
const { gradleTimes, joinStreams } = require('./gradle-steps');
const { registerProjectImport, IMPORT_COMMAND, REVIEW_PENDING_MODEL_COMMAND,
 CANCEL_PENDING_COMMAND } = require('./project-import-vscode');
const { registerProjectStructure, chosenLevels } = require('./project-structure-vscode');
const { levelSettings, moduleFileLevel } = require('./iml-language-level');
const { registerModuleFromExisting } = require('./module-from-existing-vscode');
const { createModelRenewal } = require('./model-renewal');
const { addressesFor } = require('./engine-client');
const { createCompilerOptions } = require('./compiler-settings-vscode');
const { createBuildSettings } = require('./build-settings-vscode');
// CONFIRM_MS: how long the engine may take to list a project that it has just imported.
const IMPORT_BUDGET_MS=180000,CONFIRM_MS=20000;
const CONFIG_KEY='rocketbrain.java.workbench.configurations.v18',SELECTED_CONFIG_KEY='rocketbrain.java.workbench.selectedConfiguration.v1',SECRET_PREFIX='rocketbrain.java.workbench.environment.',RUN_MARKER=Spring.marker,SPRING_SECRET_PREFIX='rocketbrain.java.workbench.spring.';
const COMMANDS=['refresh','resync','build','tasks','runTask','configureRun','configureSpringRun','run','debug','startRunGroup','stop','deleteRunConfiguration','exportSharedRun','importSharedRun','reviewRuntimes','changeRuntime','revealProjectDependency','revealBuildOutput','mavenResolution','sourceTarget','openSource'].map(n=>'rocketbrain.java.workbench.'+n);
const ALLOWED=new Set(['java.project.getAll','java.project.getSettings','java.project.getClasspaths','java.project.changeImportedProjects','vscode.java.resolveMainClass']);
function registerJavaWorkbench(context,vscode,java,output,{runner,backgroundTasks,desktopRunTools=false,onWorkspaceReset}={}){let disposed=false,generation=0,launchGeneration=0,refreshing=new Map(),busy=false,snapshot={format:'RocketbrainJavaWorkbench',formatVersion:1,projects:[],limits:M.LIMITS},nodes=new Map(),importContinuation=null,workspaceReset=Promise.resolve(true);const active=new Map(),pendingStarts=new Map(),operations=new Set(),waits=new Set(),changed=new vscode.EventEmitter(),subscriptions=[changed];
 const trusted=()=>{if(disposed||!vscode.workspace.isTrusted)throw M.fail('Trust the local workspace before using Java project tools.');};
 const track=fn=>{const p=Promise.resolve().then(fn);operations.add(p);void p.finally(()=>operations.delete(p)).catch(()=>{});return p;};
 const config=()=>vscode.workspace.getConfiguration('rocketbrain.java'),roots=()=>M.workspaceRoots(vscode.workspace.workspaceFolders||[]),storage=path.join((context.storageUri||context.globalStorageUri).fsPath,'java-workbench');
 const toolsOf=p=>{
  const engineJavaHome=java.getState().javaHome;
  const gradle=p.tool==='gradle' ? resolveGradleImportJdk({workspaceFolders:config().get('gradleDistribution','wrapper')==='local'?[]:roots(),engineJavaHome,
   configuredGradleJavaHome:config().get('gradleJavaHome')}) : undefined;
  const projectJdk=inspectJdk(p.jdk);
  if(gradle?.issue&&(gradle.javaHome||!projectJdk||gradle.findings.some(item=>projectJdk.major>item.maxJava)))throw M.fail(gradle.issue);
  return {javaHome:gradle?.javaHome||p.jdk||engineJavaHome,
   gradleHome:config().get('gradleHome'),mavenHome:config().get('mavenHome'),
   mavenDistribution:config().get('mavenDistribution','local'),
   mavenRunnerJavaHome:config().get('mavenRunnerJavaHome','')};
 };
 const tasks=new BuildTasks({runner:runner||nativeTaskRunner(vscode,{output,backgroundTasks}),storagePath:storage,roots,tools:toolsOf});
 // Builds started by runs and tests use the same window.
 const builds=java.builds=registerBuilds(vscode,{output,backgroundTasks,reason:()=>java.engineBuilds?.failureText(),judge:()=>java.compilerOptions.judge(),hidden:()=>java.buildWarnings?.all()??[]});subscriptions.push(builds);
 const buildSettings=java.buildSettings=createBuildSettings(vscode,{projects:()=>snapshot.projects,roots,output});
 const compilerOptions=java.compilerOptions=createCompilerOptions(vscode,{build:buildSettings,follow:async modules=>{await java.followModules?.(modules);},processingOf:root=>java.processingOf?.(root),problems:()=>java.classpathProblems?.()??[],projects:()=>snapshot.projects,roots,memory:context.workspaceState,output,jdkOf:one=>inspectJdk(one.jdk)?.major,tell:text=>builds.tell(text),
  request:(name,args)=>java.requestWorkspaceCommand(name,args)});subscriptions.push(compilerOptions,buildSettings,buildSettings.onDidChange(()=>{void compilerOptions.give();java.buildingChanged?.();}));
 if(java.engineBuilds)subscriptions.push(java.engineBuilds.onDidSay(text=>builds.tell(text)));
 async function requestOnce(name,args,cancellation,operation){if(disposed)throw M.fail('Java project operation cancelled.');trusted();if(!ALLOWED.has(name))throw M.fail('Unsupported Java project command.');if(M.cancelled(cancellation))throw M.fail('Java project operation cancelled.');const explicit=operation?.kind==='explicit-project-configuration',timeout=operation?.isWatched?Infinity:explicit?Math.min(IMPORT_BUDGET_MS,operation.deadline-Date.now()):M.LIMITS.metadataMs,timeoutError=()=>M.fail(explicit?'Java project configuration exceeded its 180-second limit. Its job may still be running. Check Java output, then refresh project metadata instead of replaying import.':'Java project metadata timed out. Wait for import to finish and refresh again.');if(timeout<=0)throw timeoutError();const source=new vscode.CancellationTokenSource();let sub,timer,rejectCancelled;const interrupted=new Promise((_,reject)=>{rejectCancelled=reject;}),cancel=()=>{source.cancel();rejectCancelled(M.fail(explicit?'Java project configuration wait cancelled. Its job may still be running; inspect Java output and refresh metadata instead of replaying import.':'Java project operation cancelled.'));};if(cancellation?.onCancellationRequested)sub=cancellation.onCancellationRequested(cancel);else if(cancellation?.addEventListener){cancellation.addEventListener('abort',cancel,{once:true});sub={dispose:()=>cancellation.removeEventListener('abort',cancel)};}waits.add(cancel);try{return await Promise.race([java.requestWorkspaceCommand?java.requestWorkspaceCommand(name,args,source.token):java.executeWorkspaceCommand(name,...args),interrupted,new Promise((_,reject)=>{if(timeout!==Infinity)timer=setTimeout(()=>{source.cancel();if(!explicit)java.engineBuilds?.unanswered();reject(timeoutError());},timeout);})]);}finally{clearTimeout(timer);waits.delete(cancel);sub?.dispose();source.dispose();}}

 async function request(name,args,cancellation,operation){for(;;){try{return await requestOnce(name,args,cancellation,operation);}catch(error){if(operation?.kind!=='explicit-project-configuration'||name!=='java.project.getSettings'||error?.code!==-32001||!/^Path must include project and resource name: \/[^/\r\n]{1,255}$/.test(error.message||''))throw error;await new Promise(resolve=>setTimeout(resolve,200));}}}
 const configurations=()=>{const values=context.workspaceState.get(CONFIG_KEY,[]);if(!Array.isArray(values)||values.length>M.LIMITS.configurations)throw M.fail('Saved Java run configurations exceed their supported bound.');return values.filter(v=>v?.format==='RocketbrainJavaRunConfiguration'&&v.formatVersion===1&&typeof v.id==='string');};
 const configurationLabel=value=>({id:value.id,name:value.name});
 const configurationRevision=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
 const listRunConfigurationsForHeader=()=>serialConfigWrite(()=>{
  trusted();
  return configurations().map(configurationLabel);
 });
 const getSelectedRunConfiguration=()=>serialConfigWrite(async()=>{
  trusted();
  const selected=context.workspaceState.get(SELECTED_CONFIG_KEY);
  if(selected===undefined)return null;
  const saved=configurations().find(value=>value.id===selected?.id);
  if(!saved||configurationRevision(saved)!==selected.revision){
   await context.workspaceState.update(SELECTED_CONFIG_KEY,undefined);
   return null;
  }
  return configurationLabel(saved);
 });
 const selectRunConfiguration=arg=>serialConfigWrite(async()=>{
  trusted();
  const id=typeof arg==='string'?arg:arg?.id;
  if(arg===null||id===null){
   await context.workspaceState.update(SELECTED_CONFIG_KEY,undefined);
   return null;
  }
  const saved=configurations().find(value=>value.id===id);
  if(!saved)throw M.fail('Choose a saved Java run configuration.');
  await context.workspaceState.update(SELECTED_CONFIG_KEY,{id:saved.id,revision:configurationRevision(saved)});
  return configurationLabel(saved);
 });
 const runtimeReview=createRuntimeReview(vscode,{trusted,java,ensureProject,request,config,save:saveRunConfiguration,
   getConfiguration:id=>configurations().find(item=>item.id===id)});
 function project(value){
  let real;
  try { real=M.physicalWorkspacePath(value,roots()); } catch { /* An observed ID can also select a project. */ }
  const found=snapshot.projects.find(p=>p.id===value||p.uri===value||p.root===value||
   real&&(p.buildOnly?p.root===real:path.relative(p.root,real)===''));
  if(!found)throw M.fail('Choose a currently observed Java project. Refresh the Java Projects view first.');
  const workspace=roots();
  const current=found.buildOnly?M.physicalWorkspacePath(found.root,workspace):M.workspacePath(found.root,workspace);
  if(current!==found.root)throw M.fail('The project path changed after observation.');
  if(found.reactorMembers){
   const members=M.mavenReactorMembers(found.root,workspace);
   if(JSON.stringify(members)!==JSON.stringify(found.reactorMembers)){
    throw M.fail('The reviewed Maven reactor membership changed. Refresh the Java Projects view.');
   }
  }
  return found;
 }
 function node(kind, value, children = []) {
  const record = { ...value, kind, children };
  nodes.set(record.id, record);
  for (const child of children) child.parentId = record.id;
  return record;
 }
 function rebuild() {
  nodes = new Map();
  const projects = snapshot.projects.map(project => {
   const { id: projectId } = project;
   const taskNodes = tasks.list(project).map(task => node('task', { ...task, projectId }));
   const taskGroup = node('group', { id: projectId + ':tasks', name: 'Build tasks · ' + taskNodes.length }, taskNodes);
   if (project.buildOnly) return node('project', project, [taskGroup]);
   const sources = project.sourceRoots.map(source => node('source', { ...source, projectId },
    source.packages.map(pkg => node('package', { ...pkg, projectId },
     pkg.files.map(file => node('file', { ...file, projectId }))))));
   const outputs = project.outputRoots.map(item => node('output', { ...item, projectId,
    id: M.id('output', [projectId, item.path]), name: path.relative(project.root, item.path) || '.' }));
   const libraries = librariesOf(project).map(library => node('library', { ...library, pathKind: library.kind, projectId }));
   const runs = configurations().filter(config => config.projectUri === forEditor(project.uri))
    .map(config => node('configuration', { ...publicConfiguration(config), projectId }));
   return node('project', project, [
    node('group', { id: projectId + ':sources', name: 'Source roots' }, sources),
    node('group', { id: projectId + ':outputs', name: 'Build outputs' }, outputs),
    node('group', { id: projectId + ':libraries', name: 'Dependencies · ' + libraries.length }, libraries),
    taskGroup,
    node('group', { id: projectId + ':runs', name: 'Run configurations · ' + runs.length }, runs)
   ]);
  });
  if (!importContinuation || !roots().some(root => path.resolve(root).toLowerCase() ===
    path.resolve(importContinuation.root).toLowerCase())) return projects;
  const { root, model, state } = importContinuation;
  const label = { pending: 'Java import pending', syncing: 'Importing Java project',
   'trust-needed': 'Java import needs trust', 'setup-needed': 'Java engine did not start',
   'retry-required': 'Java import needs retry', 'not-discovered': 'Java sources not discovered',
   'source-indexed': 'Java source index active',
   'review-required': 'Java import outcome uncertain',
   'model-review': 'Java import needs model review' }[state] || 'Java import needs attention';
  const originLabel = importContinuation.origin === 'clone' ? 'Cloned project · ' : '';
  const actions = [];
  const action = (suffix, name, command) => actions.push(node('importAction', {
   id: 'rocketbrain:java-import:' + suffix, name, command, path: root }));
  if (state === 'trust-needed') action('trust', 'Manage Project Trust', 'workbench.trust.manage');
  if (state === 'setup-needed') action('setup', 'Show Java Log', 'rocketbrain.java.engineProblem');
  if (state === 'source-indexed') action('detach-index', 'Detach Source Index', 'rocketbrain.java.workbench.detachSourceIndex');
  if (state !== 'syncing' && state !== 'review-required' && state !== 'source-indexed')
   action('model', 'Review Project Model', REVIEW_PENDING_MODEL_COMMAND);
  if (state !== 'syncing' && state !== 'model-review' && state !== 'source-indexed') action('continue', state === 'retry-required' || state === 'setup-needed'
   ? 'Retry Java Import' : state === 'not-discovered' ? 'Retry Java Discovery' :
   state === 'review-required' ? 'Check Java Project Status' : 'Continue Java Import', IMPORT_COMMAND);
  if (state !== 'syncing' && state !== 'review-required')
   action('cancel', 'Stop Java Import', CANCEL_PENDING_COMMAND);
  const status = node('importStatus', { id: 'rocketbrain:java-import', name: originLabel + label, state, model,
   description: model.charAt(0).toUpperCase() + model.slice(1) + ' · ' +
    ({ pending: 'Waiting to continue', syncing: 'Reading project model',
     'trust-needed': 'Trust required', 'setup-needed': 'Engine unavailable',
     'source-indexed': 'Source navigation only; Gradle model import incomplete',
     'retry-required': 'Review Java output', 'not-discovered': 'No source root reported by JDT',
     'review-required': 'Review Java output before new import',
     'model-review': 'Choose a current project model' }[state] || 'Review required'), path: root }, actions);
  return [status, ...projects];
 }
 let configWrites=Promise.resolve();
 const serialConfigWrite=action=>{
  const result=configWrites.then(action);
  configWrites=result.catch(()=>{});
  return result;
 };
 function publicConfiguration(value){
  const {springSecretId,environmentSecretId,...summary}=value;
  return summary;
 }
 function runEnvironmentKey(value){return SECRET_PREFIX+(value.environmentSecretId||value.id);}
 async function readRunEnvironment(value){
  if(!value)return {};
  const raw=await context.secrets.get(runEnvironmentKey(value));
  if(value.environmentSecretId&&raw===undefined)throw M.fail('The saved run environment is unavailable. Review the configuration.');
  let parsed;
  try{parsed=JSON.parse(raw||'{}');}
  catch{throw M.fail('The saved run environment is unavailable. Review the configuration.');}
  return value.options?parsed:M.environment(parsed);
 }
 async function readSpringSettings(value){
  if(!value?.springBoot)return null;
  // The dialog may keep a Spring Boot configuration without profiles and properties.
  if(!value.springBoot.properties?.length)return value.options?{...value.springBoot,properties:[]}:Spring.restoreSpringLaunch(value.springBoot,[]);
  let values;
  try{values=JSON.parse(await context.secrets.get(SPRING_SECRET_PREFIX+value.springSecretId));}
  catch{throw M.fail('The saved Spring launch values are unavailable. Review the configuration and enter the values again.');}
  if(value.options&&Array.isArray(values)&&values.length===value.springBoot.properties.length)
   return {...value.springBoot,properties:value.springBoot.properties.map((property,index)=>({...property,value:String(values[index])}))};
  return Spring.restoreSpringLaunch(value.springBoot,values);
 }
 let treeRoots=[];const refreshTree=()=>{treeRoots=rebuild();changed.fire(undefined);};
 const contexts = { project: 'rocketbrainJavaProject', importStatus: 'rocketbrainJavaImportStatus',
  importAction: 'rocketbrainJavaImportAction', source: 'rocketbrainJavaSourceRoot', package: 'rocketbrainJavaPackage',
  file: 'rocketbrainJavaFile', library: 'rocketbrainJavaLibrary', output: 'rocketbrainJavaBuildOutput', task: 'rocketbrainJavaBuildTask',
  configuration: 'rocketbrainJavaRunConfiguration' };
 const provider = {
  onDidChangeTreeData: changed.event,
  getChildren: item => item ? nodes.get(item.id)?.children || [] : treeRoots,
  getParent: item => nodes.get(nodes.get(item.id)?.parentId),
  getTreeItem(element) {
   const item = nodes.get(element.id);
   if (!item) throw M.fail('This Java tree item expired.');
   const result = new vscode.TreeItem(item.name || item.path, item.children.length
    ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
   result.id = item.id;
   result.contextValue = contexts[item.kind] || 'rocketbrainJavaGroup';
   result.tooltip = item.path || item.uri || item.description || item.mainClass || item.name;
   if (item.kind === 'importStatus') {
    result.description = item.description;
    result.tooltip = item.name + '\n' + item.description + '\n' + item.path;
   }
   if (item.kind === 'importAction') result.command = { command: item.command, title: item.name,
    ...(item.command === IMPORT_COMMAND && { arguments: [{ uri: vscode.Uri.file(item.path) }] }),
    ...([REVIEW_PENDING_MODEL_COMMAND, CANCEL_PENDING_COMMAND].includes(item.command) &&
     { arguments: [{ root: item.path }] }) };
   if (item.kind === 'project') result.description = [item.tool, item.buildOnly && item.packaging,
    item.compliance && 'Java ' + item.compliance,
    item.languages?.includes('kotlin') && 'Kotlin', item.languages?.includes('groovy') && 'Groovy'].filter(Boolean).join(' · ');
   if (item.kind === 'task') result.description = item.buildName ? item.buildName + ' · ' + item.group : item.group;
   if (item.kind === 'configuration') result.description = (item.springBoot ? 'Spring Boot · ' : '') + item.mainClass;
   if (item.kind === 'source') {
    result.description = item.unavailable ? 'Unavailable source path' :
     [item.scope !== 'unspecified' && item.scope, item.generated && 'generated'].filter(Boolean).join(' · ');
    if (item.outputPath) result.tooltip = item.path + '\nBuild output · ' + item.outputPath;
   }
   if (item.kind === 'library') {
    result.description = item.projectDependency ? 'Project · ' + item.projectDependency.name :
     item.unavailable ? 'Unavailable metadata' : item.pathKind === 'modulepath' ? 'Module path' : 'Library';
    if (item.projectDependency) result.command = { command: 'rocketbrain.java.workbench.revealProjectDependency',
     title: 'Reveal Dependent Java Project', arguments: [item.id] };
   }
   if (item.kind === 'output') {
    result.description = [item.default && 'default', ...item.scopes, !item.exists && 'not built'].filter(Boolean).join(' · ');
    if (item.exists) result.command = { command: 'rocketbrain.java.workbench.revealBuildOutput',
     title: 'Reveal Java Build Output', arguments: [item.id] };
   }
   if (item.kind === 'file') {
    result.resourceUri = uriInEditor(item.uri);
    result.command = { command: COMMANDS.at(-1), title: 'Open Java source', arguments: [item.id] };
   }
   return result;
  }
 };
 const tree=vscode.window.createTreeView('rocketbrain.javaProjects',{treeDataProvider:provider,showCollapseAll:true});subscriptions.push(tree);
 // Which engine answers, and whether it has read everything: its listeners ask it anew when that changed, also about the same projects.
 const engineNow=()=>JSON.stringify([java.engineProcess?.().pid,java.getState?.().ready]);
 // buildReadings: how many readings came after the engine had taken in a build. Who compares the projects (src/project-model-changes.js) hears
 // of those by this number.
 let readings=0,latest=0,buildReadings=0,toldEngine,hasNews=false;
 // Every request starts an engine that isn't there. Who waits for a reading that ended because the engine was stopped or broke down must not
 // have it back by asking once more.
 const isEngineGone=()=>{const state=java.getState?.();return Boolean(state?.stopping)||['stopped','error'].includes(state?.state);};
 // One reading serves everyone who asks before it looks at the disk. Who asks later may have changed what it has read already, and gets the
 // next one; so does who asks after the engine has said that it knows something new (hasNews). A change is told only when the projects are
 // others than before, or when the build was read anew (operation, hasNews): what the engine has learnt of its tests and their libraries
 // isn't in the projects.
 async function refresh(options={},operation){
  trusted();
  const key=operation||null,running=refreshing.get(key),
   shared=running&&(!running.isReading&&!hasNews?running:running.next??={cancellation:options.cancellation,answer:running.answer.catch(error=>{if(isEngineGone())throw error;}).then(()=>refresh(options,operation))});
  // When the one who asked first gives up, the others still get their projects.
  if(shared)return shared.answer.catch(error=>{if(!M.cancelled(shared.cancellation)||M.cancelled(options.cancellation)||isEngineGone())throw error;return refresh(options,operation);});
  const reading={isReading:false,cancellation:options.cancellation},ticket=generation,order=++readings,isNews=hasNews;
  hasNews=false;
  let textOf;
  reading.answer=(async()=>{
   const engine=engineNow(),next=await M.collectProjects({request:(name,args,cancellation)=>request(name,args,cancellation,operation),
    folders:vscode.workspace.workspaceFolders||[],isEngineOwn:file=>{const data=java.getState?.().workspaceData;return Boolean(data)&&!/^\.\.|^[A-Za-z]:/u.test(path.relative(data,String(file)));},cancellation:options.cancellation,openText:file=>(textOf??=renewal.openText())(file),onRead:()=>{reading.isReading=true;}});
   const stillHere=()=>{trusted();if(ticket!==generation)throw M.fail('Workspace folders changed during Java project refresh.');};
   stillHere();
   if(operation)levels.clear();
   await giveLevels(next.projects);await compilerOptions.give(next.projects);stillHere();
   // The annotation processors that cannot run in the engine (processor-failure.js). The modules are compiled for it, which no reading waits for.
   void java.engineBuilds?.given();
   if(operation||isNews)buildReadings++;
   if(order<latest){if(operation||isNews)refreshTree();return getSnapshot();} // A reading that began later was faster.
   latest=order;
   const isSame=isDeepStrictEqual(next.projects,snapshot.projects);
   snapshot=isSame?{...next,projects:snapshot.projects}:next;
   if(!isSame||operation||isNews||engine!==toldEngine){toldEngine=engine;refreshTree();}
   await M.nextTurn();stillHere();
   return getSnapshot();
  })().catch(error=>{
   hasNews||=isNews;
   // A project that is too large to be shown is built all the same, and the engine is through with it.
   if(!M.cancelled(options.cancellation)&&!isEngineGone()&&!/timed out/u.test(error?.message||''))void java.engineBuilds?.given();
   throw error;
  }).finally(()=>{if(refreshing.get(key)===reading)refreshing.delete(key);});
  refreshing.set(key,reading);
  return reading.answer;
 }
 // The language levels of IntelliJ IDEA's files. The engine is told once for each level that they give a project, and again when it is another
 // engine, imported something or has the project as one of another kind. What is chosen in Project Structure in between stays.
 const levels=new Map();
 async function giveLevels(projects){
  for(const one of projects){
   const wanted=moduleFileLevel(one,roots(),java.projectSdks?.chosenVersion?.(),chosenLevels(context.workspaceState,one.uri)),given=JSON.stringify([java.engineProcess?.().pid,one.tool,wanted]);
   if(levels.get(one.uri)===given)continue;
   levels.set(one.uri,given);if(!wanted||wanted===one.compliance)continue;
   try{const answer=await java.requestWorkspaceCommand('java.project.updateSettings',[one.uri,levelSettings(wanted)]);if(answer?.status===false)throw Error(answer.message);one.compliance=wanted;}
   catch(error){output.appendLine('Java Projects: the language level '+wanted+' of '+one.name+' was not taken: '+error.message);}
  }
 }
 // Whether a saved source file stands in another package than the view shows, or than it was read last. A reading that failed may have read
 // the file as it is now, and one that somebody else asked for may still be on its way with what the file was a moment ago.
 let shown={};
 async function packageMoved(file){
  if(await M.packageMoved(file))return true;
  const {projects}=snapshot;
  if(shown.projects!==projects)shown={projects,packages:new Map(projects.flatMap(item=>(item.sourceRoots||[]).flatMap(root=>root.packages.flatMap(one=>one.files.map(entry=>[M.fileKey(entry.path),one])))))};
  const before=shown.packages.get(M.fileKey(file)),text=before&&await fs.promises.readFile(file,'utf8').catch(()=>undefined);
  return text===undefined||M.packageIn(file,text)!==(before.unresolved?null:before.name==='(default package)'?'':before.name);
 }
 // In here the projects have their real paths. The editor and the disk name a file by the folder that was opened, which may be reached through
 // a link, and so do all who get the projects from here (forEditor).
 let linked;
 const addresses=()=>(linked??={now:addressesFor(vscode)}).now;
 const placeOf=file=>addresses()?.toEngine(file)??file,forEditor=value=>addresses()?.toEditor(value)??value,uriInEditor=uri=>vscode.Uri.parse(forEditor(uri));
 // How many reloads that somebody asked for are under way.
 let reloads=0;
 // The engine drops a Maven module when its folder goes, and doesn't list it again when the folder is back: an import passes over a pom.xml
 // that stands in a project it has. So it lets go of the projects around the module and imports the outermost of them anew. A Gradle build
 // would run its scripts for that, which only an explicit reload does.
 async function bringBack(missing){
  const poms=missing.filter(root=>fs.existsSync(path.join(root,'pom.xml'))),imports=new Set(),drops=new Set();
  if(!poms.length||java.getSourceFallback?.())return[];
  // Such a reload brings them back itself.
  if(busy||tasks.running||reloads)return undefined;
  for(const root of poms){
   const around=snapshot.projects.filter(one=>one.tool==='maven'&&one.root!==root&&M.inside(one.root,root)).sort((a,b)=>a.root.length-b.root.length);
   if(!around.length&&poms.some(other=>other!==root&&M.inside(other,root)))continue;
   for(const one of around)drops.add(one.uri);
   imports.add(pathToFileURL(path.join(around[0]?.root??root,'pom.xml')).href);
  }
  renewal.importStarts();
  await request('java.project.changeImportedProjects',[[...imports],[],[...drops]],undefined,{kind:'explicit-project-configuration',deadline:Date.now()+IMPORT_BUDGET_MS});
  return poms;
 }
 const renewal=createModelRenewal(vscode,{projects:()=>snapshot.projects,packageIn:M.packageIn,packageMoved,fileKey:M.fileKey,placeOf,read:()=>track(()=>refresh()),bringBack:missing=>track(()=>bringBack(missing)),isBusy:error=>/^Java project metadata timed out\./.test(error?.message||''),
  canRead:()=>{const state=java.getState?.();return vscode.workspace.isTrusted&&state?.state==='running'&&!state.indexingPending&&!state.stopping;},
  note:error=>{if(!disposed)output.appendLine('Java Projects: '+error.message);}});
 subscriptions.push(renewal);
 // An import, a reload or a changed module file: what was read before the engine is through with it may be old.
 const toldByEngine=java.onDidChangeProjects?.(what=>{hasNews=true;renewal.engineSays(what);});
 if(toldByEngine)subscriptions.push(toldByEngine);

 // Many ask for the model, some at every caret or row: this copy of plain data takes a tenth of the time of structuredClone.
 const copyOf=value=>{
  if(Array.isArray(value))return value.map(copyOf);
  if(!value||typeof value!=='object')return value;
  const copy={...value};
  for(const key in copy)if(typeof copy[key]==='object')copy[key]=copyOf(copy[key]);
  return copy;
 };
 function getSnapshot(){return copyOf({...snapshot,buildReadings,limits:{...snapshot.limits,importMs:IMPORT_BUDGET_MS},configurations:configurations().map(publicConfiguration),runs:[...active.values()].map(r=>({runId:r.runId,configurationId:r.configurationId,sessionId:r.session.id,state:r.state,debug:r.debug})),taskRunning:tasks.running});}
 async function ensureProject(value){if(!snapshot.projects.length)await refresh();return project(value);}
 // What a build file is compared by: a .project by what it says, because the engine writes into it, and by its bytes for a caller that wrote it.
 const descriptorDigests=file=>{const text=fs.readFileSync(file,'utf8');return[...path.basename(file)==='.project'?[descriptionDigest(text)]:[],M.hash(text)];};
 // Somebody wrote a build file while it was loaded. Sync Changes tells this from a load that failed.
 const changedMeanwhile=message=>Object.assign(M.fail(message),{isChangedMeanwhile:true});
 // Who keeps what a project was last loaded from hears of each reload: { roots, tool } when it starts, and the answer is called when it is through.
 const reloadListeners=new Set();
 const onReload=listener=>{reloadListeners.add(listener);return{dispose(){reloadListeners.delete(listener);}};};
 async function resyncProject(options){
  reloads++;let endings=[];
  const starts=(roots,tool)=>{endings=[...reloadListeners].map(listener=>listener({roots,tool}));};
  try{const result=await reloadProject(options,starts);for(const end of endings)await end?.();return result;}finally{reloads--;}
 }
 async function reloadProject(options,starts){
  trusted();
  if (java.getSourceFallback?.()) {
   throw M.fail('Detach the source-only Java index before importing another project model.');
  }
  if(options?.allowProjectExecution!==true)throw M.fail('Choose explicit project import/update before executing build configuration.');
  if(busy||tasks.running)throw M.fail('Finish the current managed Java operation first.');
  const operation={kind:'explicit-project-configuration',deadline:Date.now()+IMPORT_BUDGET_MS};
  const workspace=roots(),root=M.physicalWorkspacePath(options.projectUri,workspace),uri=pathToFileURL(root).href;
  if(options.expectedFingerprint&&M.buildFingerprint(root)!==options.expectedFingerprint){
   throw M.fail('The reviewed project build files changed. Review the import again.');
  }
  let selectedDescriptor;
  if(options.configurationFile){
   selectedDescriptor=M.physicalWorkspacePath(options.configurationFile,workspace,{directory:false});
   if(path.dirname(selectedDescriptor)!==root||!['pom.xml','build.gradle','build.gradle.kts','.project'].includes(path.basename(selectedDescriptor))){
    throw M.fail('Choose a build descriptor at the root of the reviewed project.');
   }
   if(options.expectedDescriptorDigest&&!descriptorDigests(selectedDescriptor).includes(options.expectedDescriptorDigest)){
    throw M.fail('The reviewed project descriptor changed. Review the import again.');
   }
  }
  const reviewedDescriptor=selectedDescriptor&&descriptorDigests(selectedDescriptor)[0];
  const expectedModel=options.expectedModel||null;
  const observedModel=natures=>M.projectToolFromNatures(natures)||
   (expectedModel==='eclipse'&&Array.isArray(natures)&&
    natures.includes('org.eclipse.jdt.core.javanature')&&
    !natures.includes('org.eclipse.m2e.core.maven2Nature')&&
    !natures.includes('org.eclipse.buildship.core.gradleprojectnature')?'eclipse':null);
  if(expectedModel){
   const selectedName=selectedDescriptor&&path.basename(selectedDescriptor);
   const descriptorModel=selectedName==='pom.xml'?'maven':
    ['build.gradle','build.gradle.kts'].includes(selectedName)?'gradle':
    selectedName==='.project'?'eclipse':null;
   if(!options.expectedFingerprint||!options.expectedDescriptorDigest||descriptorModel!==expectedModel){
    throw M.fail('Select and review the exact Maven or Gradle build file, or Eclipse project file, before changing its imported model.');
   }
  }
   const packaging=expectedModel==='gradle'||expectedModel==='eclipse'?null:M.mavenBuildOnlyPackaging(root);
  const buildIdentity=packaging&&M.buildFingerprint(root);
   const buildModel=expectedModel==='maven'||expectedModel==='gradle'?expectedModel:null;
   const graph=buildModel||packaging==='pom'
    ?M.verifiedModuleGraph(root,expectedModel||'maven',workspace):undefined;
   if(options.expectedModuleFingerprint&&graph?.fingerprint!==options.expectedModuleFingerprint){
    throw M.fail('The reviewed project module graph changed. Review the import again.');
   }
   const reviewedModules=()=>reviewProjectSelection(root).available.find(item=>
     item.model==='gradle'&&item.path===selectedDescriptor)?.moduleReview;
   const moduleReview=options.expectedModuleReviewFingerprint&&expectedModel==='gradle'
    ?reviewedModules():undefined;
   if(options.expectedModuleReviewFingerprint&&
      (moduleReview?.fingerprint!==options.expectedModuleReviewFingerprint||graph||moduleReview.complete)){
    throw M.fail('The reviewed Gradle module declarations changed. Review the import again.');
   }
   const partialMembers=moduleReview?.members.map(item=>{
    const member=M.physicalWorkspacePath(item.root,workspace);
    if(member===root||!M.inside(root,member))throw M.fail('A reviewed Gradle module left the project root.');
    return member;
   });
   if(partialMembers?.length>M.LIMITS.projects)throw M.fail(`Inspect at most ${M.LIMITS.projects} reviewed Gradle modules.`);
   const members=graph?.members;
   const requiredMembers=members?.filter(member=>expectedModel!=='maven'||
     !M.mavenBuildOnlyPackaging(member));
   const args=packaging||members?.length||partialMembers?.length?M.includeNonJavaProjects:[];
  let listed=new Set();
  const observed=async requireMembers=>{
   const entries=await request('java.project.getAll',args,options.cancellation,operation);
   if(!Array.isArray(entries)||entries.length>M.LIMITS.projects)throw M.fail(`Inspect at most ${M.LIMITS.projects} imported Java and Maven build projects.`);
   const physical=listed=M.observedProjectRoots(entries,workspace);
    const available=partialMembers?.filter(member=>physical.has(member))||[];
    const complete=requiredMembers?.length&&requiredMembers.every(member=>physical.has(member));
    if(requireMembers&&requiredMembers?.length&&!complete)return [];
    if(physical.has(root))return [uri,...(complete?requiredMembers.map(member=>pathToFileURL(member).href):
      available.map(member=>pathToFileURL(member).href))];
    if(complete)return requiredMembers.map(member=>pathToFileURL(member).href);
    if(available.length)return available.map(member=>pathToFileURL(member).href);
   return [];
  };
  if(expectedModel==='maven'||!expectedModel&&
    (selectedDescriptor?path.basename(selectedDescriptor)==='pom.xml':
      fs.lstatSync(path.join(root,'pom.xml'),{throwIfNoEntry:false})?.isFile())){
   await java.ensureMavenImportRuntime?.(root);
  }
  // While the engine takes in another change it lists a part of the projects only. That one ends by itself, and this one has its own time.
  const settled=java.projectsSettled?.();let isSettled=!settled;void settled?.then(()=>{isSettled=true;});
  while(!isSettled&&!disposed&&!M.cancelled(options.cancellation))await Promise.race([settled,new Promise(resolve=>setTimeout(resolve,200))]);
  if(settled)operation.deadline=Date.now()+IMPORT_BUDGET_MS;
  const updates=await observed(),known=updates.length>0;
   const partialNeedsRootImport=Boolean(moduleReview&&known&&!updates.includes(uri));
   if(expectedModel&&known&&!updates.includes(uri)&&!requiredMembers?.length&&!moduleReview){
    throw M.fail('The selected project root is not directly reported by the Java engine. Review its imported modules first.');
   }
  let replaceModel=false;
  if(expectedModel&&known){
    if(!updates.includes(uri)){
     for(const memberUri of updates){
      const settings=await request('java.project.getSettings',[memberUri,['org.eclipse.jdt.ls.core.natureIds']],options.cancellation,operation);
      if(observedModel(settings?.['org.eclipse.jdt.ls.core.natureIds'])!==expectedModel){
       throw M.fail('Switching build models for an already imported multi-module project is not supported. No model was changed.');
      }
     }
    }else{
     const settings=await request('java.project.getSettings',[uri,['org.eclipse.jdt.ls.core.natureIds']],options.cancellation,operation);
     replaceModel=observedModel(settings?.['org.eclipse.jdt.ls.core.natureIds'])!==expectedModel;
    }
   if(replaceModel){
    const entries=await request('java.project.getAll',args,options.cancellation,operation);
    const physical=M.observedProjectRoots(entries,workspace);
    if([...physical].some(other=>other!==root&&M.inside(root,other))){
     throw M.fail('Switching build models for an already imported multi-module project is not supported. No model was changed.');
    }
   }
  }
  const configuration=known&&!partialNeedsRootImport?null:selectedDescriptor||['pom.xml','build.gradle','build.gradle.kts','.project']
   .map(name=>path.join(root,name)).find(file=>fs.existsSync(file));
  if(!known&&!configuration)throw M.fail('Choose a Maven, Gradle or Eclipse project with an observed local build configuration.');
  const descriptor=(replaceModel?selectedDescriptor:configuration)&&
   M.physicalWorkspacePath(replaceModel?selectedDescriptor:configuration,workspace,{directory:false});
  if(buildIdentity&&M.buildFingerprint(root)!==buildIdentity)throw M.fail('The reviewed Maven build descriptor changed.');
  // A module that the build names and the engine doesn't have, because it is new or its folder was away, comes with no update: as in bringBack
  // the engine lets go of the projects around it and imports the build anew.
  const absent=graph&&expectedModel!=='gradle'&&!replaceModel&&updates.includes(uri)?requiredMembers.filter(member=>!listed.has(member)):[];
  const around=absent.length?[...listed].filter(other=>M.inside(root,other)&&absent.some(member=>M.inside(other,member))):[];
  const urls=files=>files.map(file=>pathToFileURL(file).href);
  renewal.importStarts();starts([root,...members??[],...partialMembers??[]],expectedModel||(descriptor&&path.basename(descriptor)==='pom.xml'||packaging?'maven':'gradle'));
  // A build can load for a long time what a changed file asks for. The answer comes when the engine is through with it, and an engine that gets
  // stuck there is noticed (createProjectChanges), so the time for the reading begins after it.
  operation.isWatched=known&&Boolean(settled);
  await request('java.project.changeImportedProjects',absent.length?
   [urls([path.join(root,'pom.xml')]),urls(requiredMembers.filter(member=>listed.has(member)&&!around.includes(member))),urls(around)]:[
   descriptor?[pathToFileURL(descriptor).href]:[],replaceModel||partialNeedsRootImport?[]:updates,replaceModel?[uri]:[]
  ],options.cancellation,operation);
  if(operation.isWatched){operation.isWatched=false;operation.deadline=Date.now()+IMPORT_BUDGET_MS;}
  // The engine answers when it is through with the import. What it doesn't have a while later it could not take in.
  const unconfirmed=()=>M.fail('The Java engine did not confirm the selected '+(expectedModel?expectedModel+' ':'')+'project model. Inspect Java output before retrying.');
  const confirmBy=Date.now()+CONFIRM_MS,pause=async()=>{if(Date.now()>confirmBy)throw unconfirmed();await new Promise(resolve=>setTimeout(resolve,200));};
  if(replaceModel){
   while(true){
    if((await observed(true)).length){
     const settings=await request('java.project.getSettings',[uri,['org.eclipse.jdt.ls.core.natureIds']],options.cancellation,operation);
     if(observedModel(settings?.['org.eclipse.jdt.ls.core.natureIds'])===expectedModel)break;
    }
    await pause();
   }
   }else if(!known||requiredMembers?.length){
   while(!(await observed(true)).length)await pause();
  }
  const result=await refresh({cancellation:options.cancellation},operation);
  if(expectedModel){
   // A Maven root that only holds modules is listed without natures (workbench-model.js). When its modules are not proven, as with profiles
   // or without the folder of one, that it is listed is all there is to see.
   const imported=result.projects.find(project=>project.root===root),isListed=imported?.buildOnly&&imported.tool===expectedModel;
    const modulesConfirmed=requiredMembers?.length&&requiredMembers.every(member=>
      result.projects.some(project=>project.root===member&&
        observedModel(project.natures)===expectedModel));
    const partialConfirmed=moduleReview&&result.projects.some(project=>
      (project.root===root||partialMembers.includes(project.root))&&
      observedModel(project.natures)==='gradle');
    if(moduleReview?!partialConfirmed:requiredMembers?.length?!modulesConfirmed:
      !isListed&&observedModel(imported?.natures)!==expectedModel){
    throw unconfirmed();
   }
  }
  if(options.expectedFingerprint&&M.buildFingerprint(root)!==options.expectedFingerprint){
   throw changedMeanwhile('The reviewed project build files changed during import. Refresh and review the project again.');
  }
  if(selectedDescriptor&&options.expectedDescriptorDigest&&descriptorDigests(selectedDescriptor)[0]!==reviewedDescriptor){
   throw changedMeanwhile('The reviewed project descriptor changed during import. Refresh and review the project again.');
  }
   if(options.expectedModuleFingerprint&&M.verifiedModuleGraph(root,expectedModel,workspace)?.fingerprint!==
     options.expectedModuleFingerprint){
    throw changedMeanwhile('The reviewed project module graph changed during import. Refresh and review the project again.');
   }
   if(moduleReview&&reviewedModules()?.fingerprint!==
     options.expectedModuleReviewFingerprint){
    throw changedMeanwhile('The reviewed Gradle module declarations changed during import. Refresh and review the project again.');
   }
  if(buildIdentity&&(M.buildFingerprint(root)!==buildIdentity||
     members&&JSON.stringify(M.mavenReactorMembers(root,workspace))!==JSON.stringify(members)||
      !result.projects.some(project=>M.physicalWorkspacePath(project.root,workspace)===root||
        requiredMembers?.includes(M.physicalWorkspacePath(project.root,workspace))))){
   throw M.fail('The reviewed Maven build project changed or is no longer observed.');
  }
  if(moduleReview){
   const beforeRoots=new Set(updates.map(value=>M.physicalWorkspacePath(value,workspace)));
   const confirmed=result.projects.filter(project=>
    (project.root===root||partialMembers.includes(project.root))&&
    observedModel(project.natures)==='gradle').map(project=>project.root);
   return {...result,importObservation:{rootDescriptorSubmitted:Boolean(descriptor),
    preexistingRoots:[...beforeRoots],confirmedRoots:confirmed,
    newlyObservedRoots:confirmed.filter(member=>!beforeRoots.has(member))}};
  }
  return result;
 }
 async function discoverTasks(options){trusted();const p=await ensureProject(options.projectUri||options.projectId);const value=await tasks.discover(p,options);trusted();refreshTree();return value;}
 async function runTask(options){trusted();const p=await ensureProject(options.projectUri||options.projectId),value=await tasks.run(p,options.taskId,options);refreshTree();renewal.soon();return value;}
 async function mainClasses(options){const p=await ensureProject(options.projectUri||options.projectId);if(p.buildOnly)return[];const raw=await request('vscode.java.resolveMainClass',[p.uri],options.cancellation);if(!Array.isArray(raw)||raw.length>100)throw M.fail('Select a project with at most 100 observed Java main classes.');return raw.filter(v=>typeof v.mainClass==='string'&&/^(?:[\p{L}_$][\p{L}\p{N}_$]*\.)*[\p{L}_$][\p{L}\p{N}_$]*$/u.test(v.mainClass)&&typeof v.projectName==='string').map(v=>({mainClass:v.mainClass,projectName:v.projectName}));}
 function saveRunConfiguration(options, verifyReview){
  return serialConfigWrite(async()=>{
   trusted();
   const p=await ensureProject(options.projectUri||options.projectId);
   const mains=await mainClasses({projectUri:p.uri,cancellation:options.cancellation});
   const main=mains.find(m=>m.mainClass===options.mainClass&&(!options.projectName||m.projectName===options.projectName));
   if(!main)throw M.fail('Choose a Java main class observed by the current engine.');
   const existing=configurations(),old=options.configurationId&&existing.find(c=>c.id===options.configurationId);
   if(options.configurationId&&!old)throw M.fail('This run configuration no longer exists.');
   if(!old&&existing.length>=M.LIMITS.configurations)throw M.fail(`Store at most ${M.LIMITS.configurations} Java run configurations.`);
   if(typeof options.name!=='string'||!options.name.trim()||options.name.length>120||/[\r\n\0]/.test(options.name))
    throw M.fail('Give the run configuration a short name.');
   const args=M.argumentsList(options.args),vmArgs=M.argumentsList(options.vmArgs);
   if(vmArgs.some(value=>/^(?:-cp|-classpath|--class-path|-jar|--module-path|-p|@|-agentlib:jdwp|-Xrunjdwp)/i.test(value)))
    throw M.fail('The managed run owns classpaths and the debugger agent.');
   const jdk=options.javaHome||p.jdk||java.getState().javaHome;
   const allowed=[p.jdk,java.getState().javaHome,...(config().get('projectJdks',[])||[]).map(j=>j.path)].filter(Boolean).map(v=>fs.realpathSync(v));
   if(!jdk||!allowed.some(value=>path.relative(value,fs.realpathSync(jdk))===''))throw M.fail('Choose an observed or configured independent JDK.');
   const javaExec=independentJavaExecutable(path.join(jdk,'bin',process.platform==='win32'?'java.exe':'java'));
   let prelaunch=null;
   if(options.prelaunchTaskId){
    const task=tasks.list(p).find(t=>t.id===options.prelaunchTaskId);
    if(!task)throw M.fail('Choose a currently observed prelaunch build task.');
    prelaunch={tool:task.tool,name:task.name};
   }else if(old&&options.prelaunchTaskId===undefined)prelaunch=old.prelaunch;
   const id=old?.id||crypto.randomUUID(),environmentSecretId=options.env===undefined?old?.environmentSecretId:crypto.randomUUID();
   const env=options.env===undefined?await readRunEnvironment(old):M.environment(options.env);
   const changedSpring=options.springBoot!==undefined;
   const spring=changedSpring?(options.springBoot===null?null:Spring.springLaunchOptions(options.springBoot)):await readSpringSettings(old);
   if(spring)Spring.projectSpringLaunch({args,vmArgs,env},spring);
   const nextSpringSecret=spring?.properties.length?(changedSpring?crypto.randomUUID():old.springSecretId):undefined;
   const value={format:'RocketbrainJavaRunConfiguration',formatVersion:1,id,name:options.name.trim(),projectUri:forEditor(p.uri),
    mainClass:main.mainClass,projectName:main.projectName,javaHome:path.dirname(path.dirname(javaExec)),args,vmArgs,prelaunch,
    environmentKeys:Object.keys(env),...(environmentSecretId?{environmentSecretId}:{}),
    ...(spring?{springBoot:Spring.describeSpringLaunch(spring)}:{}),...(nextSpringSecret?{springSecretId:nextSpringSecret}:{}),
    ...(old?.options?{options:{...old.options,values:{...old.options.values,args:joinArguments(args),vmArgs:joinArguments(vmArgs),
     ...(options.javaHome?{jre:path.dirname(path.dirname(javaExec))}:{})}}}:{})};
   let springStored=false,environmentStored=false;
   try{
    if(changedSpring&&nextSpringSecret){
     await context.secrets.store(SPRING_SECRET_PREFIX+nextSpringSecret,JSON.stringify(spring.properties.map(property=>property.value)));
     springStored=true;
    }
    if(options.env!==undefined){
     await context.secrets.store(runEnvironmentKey(value),JSON.stringify(env));
     environmentStored=true;
    }
    if(verifyReview)await verifyReview();
    trusted();
    await context.workspaceState.update(CONFIG_KEY,[...existing.filter(c=>c.id!==id),value]);
   }catch(error){
    if(springStored)await context.secrets.delete(SPRING_SECRET_PREFIX+nextSpringSecret).catch(()=>{});
    if(environmentStored)await context.secrets.delete(runEnvironmentKey(value)).catch(()=>{});
    throw error;
   }
   if(old&&runEnvironmentKey(old)!==runEnvironmentKey(value))
    await context.secrets.delete(runEnvironmentKey(old)).catch(()=>{});
   if(old?.springSecretId&&old.springSecretId!==nextSpringSecret)
    await context.secrets.delete(SPRING_SECRET_PREFIX+old.springSecretId).catch(()=>{});
   refreshTree();
   return structuredClone(publicConfiguration(value));
  });
 }

 // What the dialog or a project file says is kept as it is, also when the module or the class is missing; a run checks it.
 function storeRunConfiguration({id=crypto.randomUUID(),name,projectUri='',mainClass='',projectName='',javaHome='',args=[],vmArgs=[],env={},springBoot=null,options={}}){
  return serialConfigWrite(async()=>{
   trusted();
   const existing=configurations(),old=existing.find(value=>value.id===id);
   if(!old&&existing.length>=M.LIMITS.configurations)throw M.fail(`Store at most ${M.LIMITS.configurations} Java run configurations.`);
   const keys=Object.keys(env),environmentSecretId=keys.length?crypto.randomUUID():undefined,springSecretId=springBoot?.properties.length?crypto.randomUUID():undefined;
   const value={format:'RocketbrainJavaRunConfiguration',formatVersion:1,id,name,projectUri,mainClass,projectName,javaHome,args,vmArgs,prelaunch:null,environmentKeys:keys,
    ...(environmentSecretId&&{environmentSecretId}),...(springBoot&&{springBoot:Spring.describeSpringLaunch(springBoot)}),...(springSecretId&&{springSecretId}),options};
   if(environmentSecretId)await context.secrets.store(runEnvironmentKey(value),JSON.stringify(env));
   if(springSecretId)await context.secrets.store(SPRING_SECRET_PREFIX+springSecretId,JSON.stringify(springBoot.properties.map(property=>property.value)));
   const at=existing.findIndex(item=>item.id===id);
   await context.workspaceState.update(CONFIG_KEY,at<0?[...existing,value]:existing.with(at,value));
   if(old)await Promise.allSettled([runEnvironmentKey(old),old.springSecretId&&SPRING_SECRET_PREFIX+old.springSecretId].filter(Boolean).map(key=>context.secrets.delete(key)));
   refreshTree();
   return structuredClone(publicConfiguration(value));
  });
 }
 // A configuration with its environment and the values of its Spring properties.
 async function readRunConfiguration(id){
  const saved=configurations().find(value=>value.id===id);
  return saved&&{...structuredClone(publicConfiguration(saved)),env:await readRunEnvironment(saved),springBoot:await readSpringSettings(saved)??(saved.springBoot?structuredClone(saved.springBoot):null)};
 }

 function deleteRunConfiguration(configurationId){
  return serialConfigWrite(async()=>{
   trusted();
   const values=configurations(),saved=values.find(value=>value.id===configurationId);
   if(!saved)throw M.fail('This run configuration no longer exists.');
   await context.workspaceState.update(CONFIG_KEY,values.filter(value=>value.id!==configurationId));
   refreshTree();
   const keys=[runEnvironmentKey(saved),...(saved.springSecretId?[SPRING_SECRET_PREFIX+saved.springSecretId]:[])];
   const results=await Promise.allSettled(keys.map(key=>context.secrets.delete(key)));
   if(results.some(result=>result.status==='rejected'))throw M.fail('The configuration was removed. Some private values could not be deleted.');
  });
 }

 let compound;
 async function startRunGroup({ configurations: selected, cancellation }={}) {
  trusted();
  if (compound || busy || tasks.running || active.size) throw M.fail('Finish the current managed run or build before starting a run group.');
  if (!Array.isArray(selected) || selected.length<2 || selected.length>4 ||
      selected.some(entry=>typeof entry?.configurationId!=='string'||
        entry.debug!==undefined&&typeof entry.debug!=='boolean') ||
      new Set(selected.map(entry=>entry.configurationId)).size!==selected.length) {
   throw M.fail('Choose two to four distinct saved run configurations.');
  }
  const saved=configurations();
  const planned=selected.map(({ configurationId, debug })=>{
   const configured=saved.find(entry=>entry.id===configurationId);
   if (!configured) throw M.fail('Every group member must be a saved Java run configuration.');
   return { configurationId, debug:debug===true, fingerprint:JSON.stringify(configured) };
  });
  const group={id:crypto.randomUUID(),ticket:launchGeneration};
  compound=group;
  const runs=[];
  try {
   for (const { configurationId,debug,fingerprint } of planned) {
    trusted();
    if (group.ticket!==launchGeneration||M.cancelled(cancellation)) throw M.fail('The managed run group was stopped.');
    if (JSON.stringify(configurations().find(entry=>entry.id===configurationId))!==fingerprint) {
     throw M.fail('A run configuration changed during group startup.');
    }
    runs.push(await start({ configurationId,debug,cancellation },group));
   }
   return { groupId:group.id,state:'started',runs };
  } catch (error) {
   const started=runs.map(run=>active.get(run.runId)).filter(Boolean);
   const stopped=await Promise.allSettled(started.map(run=>vscode.debug.stopDebugging(run.session)));
   if (stopped.some(result=>result.status==='rejected')) {
    throw M.fail(error.message+' Some owned sessions could not be stopped. Use the managed Stop command.');
   }
   throw error;
  } finally {
   compound=undefined;
   refreshTree();
  }
 }

 // Different configurations run beside each other; a configuration that still runs is stopped and starts again.
 // Started again, a configuration ends the run before it. A run of the other kind, in the other tool window, is ended only after a yes.
 async function finishEarlier(saved,debug){
  const earlier=[...active.values()].filter(record=>record.configurationId===saved.id);
  if(desktopRunTools&&earlier.some(record=>record.debug!==debug)&&await vscode.commands.executeCommand('rocketbrain.desktop.debug.parallel',saved.name)===false)return false;
  await Promise.all(earlier.map(record=>vscode.debug.stopDebugging(record.session)));
  for(let turns=0;earlier.some(record=>active.has(record.runId))&&turns<200;turns++)await new Promise(resolve=>setTimeout(resolve,50));
  if(earlier.some(record=>active.has(record.runId)))throw M.fail('The earlier run of this configuration has not ended.');
  return true;
 }
 // The list of things before a launch, the macros and the options of a configuration belong to its runner, which comes back here
 // with `prepared`, and with `launch` for what it made of the fields. `record` is a configuration that is not kept here.
 let configurationRunner;
 async function start(options,group){
  trusted();
  if(configurationRunner&&!options.prepared&&!group)return configurationRunner(options.configurationId,options.debug===true);
  if(busy||tasks.running||compound!==group)throw M.fail('Finish the current managed run/build before starting another.');
  const {record,launch:made={}}=options,saved=record??configurations().find(value=>value.id===options.configurationId);
  if(!saved)throw M.fail('Choose a saved Java run configuration.');
  const debug=options.debug===true,ticket=generation,launchTicket=launchGeneration;
  const current=(message='Managed Java startup was cancelled or the workspace changed.')=>{
   trusted();
   if(ticket!==generation||launchTicket!==launchGeneration||M.cancelled(options.cancellation))throw M.fail(message);
  };
  let pendingRunId;
  busy=true;
  try{
   if(!options.parallel&&!await finishEarlier(saved,debug))return undefined;
   // A shared configuration can be older here than its project: then only the runner knows the module.
   const p=await ensureProject(saved.projectUri||made.projectUri),unsaved=()=>vscode.workspace.textDocuments.some(document=>document.languageId==='java'&&document.isDirty);
   if(desktopRunTools&&unsaved())await vscode.workspace.saveAll?.(false);
   if(unsaved())throw M.fail('Save modified Java sources before managed build/run.');
   if(saved.prelaunch&&!options.prepared)await prelaunch(p,saved.prelaunch,options.cancellation);
   current();
   const main=(await mainClasses({projectUri:p.uri})).find(item=>item.mainClass===saved.mainClass&&(!saved.projectName||item.projectName===saved.projectName));
   if(!main)throw M.fail('The saved main class changed. Review the run configuration.');
   current('Managed startup context changed.');
   const env=made.env??await readRunEnvironment(saved),args=made.args??saved.args,vmArgs=made.vmArgs??saved.vmArgs;
   const spring=made.spring===undefined?await readSpringSettings(saved):made.spring;
   if(spring)Spring.projectSpringLaunch({args,vmArgs,env},spring);
   current();
   if(!record&&JSON.stringify(configurations().find(value=>value.id===saved.id))!==JSON.stringify(saved))throw M.fail('Managed startup or saved configuration changed.');
   const runId=crypto.randomUUID(),javaExec=independentJavaExecutable(path.join(made.javaHome||saved.javaHome||p.jdk||java.getState().javaHome,'bin',process.platform==='win32'?'java.exe':'java'));
   const launch={type:'rocketbrain-java',request:'launch',name:saved.name,mainClass:saved.mainClass,projectName:main.projectName,javaExec,args,vmArgs,env,cwd:made.cwd||p.root,
    sourcePaths:p.sourceRoots.filter(source=>!source.unavailable).map(source=>source.path),...made.settings,[RUN_MARKER]:runId,...(spring?{[Spring.springMarker]:true}:{}),noDebug:!debug,
    ...(desktopRunTools&&!debug?{internalConsoleOptions:'neverOpen'}:{})};
   let resolve;
   const begun=new Promise(done=>{resolve=done;});
   pendingRunId=runId;
   pendingStarts.set(runId,{resolve,configurationId:saved.id,debug,cancelled:false});
   if(spring)Spring.retainSpringLaunch(runId,spring);
   const ok=await vscode.debug.startDebugging(vscode.workspace.getWorkspaceFolder(uriInEditor(p.uri)),launch,{noDebug:!debug});
   if(!ok){pendingStarts.delete(runId);throw M.fail('The managed Java launch did not start. Check Java output.');}
   let timer;
   try{
    const found=await Promise.race([begun,new Promise((_,reject)=>{timer=setTimeout(()=>reject(M.fail('The Java launch has not reported its owned session.')),10000);})]);
    if(found.cancelled||launchTicket!==launchGeneration||disposed){
     await vscode.debug.stopDebugging(found.session);
     throw M.fail('The managed launch was stopped during startup.');
    }
    return{runId,configurationId:saved.id,sessionId:found.session.id,state:found.state,debug};
   }finally{clearTimeout(timer);pendingStarts.delete(runId);}
  }finally{
   if(pendingRunId){Spring.discardSpringLaunch(pendingRunId);pendingStarts.delete(pendingRunId);}
   busy=false;
   refreshTree();
  }
 }
 async function prelaunch(p,wanted,cancellation){
  let list=tasks.list(p);
  if(!list.some(task=>task.name===wanted.name))list=await tasks.discover(p,{allowProjectExecution:true,cancellation});
  const task=list.find(item=>item.name===wanted.name&&item.tool===wanted.tool);
  if(!task)throw M.fail('The saved prelaunch task is no longer available.');
  const built=await tasks.run(p,task.id,{allowProjectExecution:true,cancellation});
  if(built.state!=='succeeded')throw M.fail('The prelaunch build failed or was cancelled; no application was started.');
 }
 async function stop(options={}){if(options.runId&&!active.has(options.runId))throw M.fail('Choose a run owned by Java Projects.');launchGeneration++;for(const [id,p] of pendingStarts){p.cancelled=true;Spring.discardSpringLaunch(id);}await tasks.stop();const runs=options.runId?[active.get(options.runId)]:[...active.values()];await Promise.all(runs.map(r=>vscode.debug.stopDebugging(r.session)));return{stopped:runs.length,taskRunning:tasks.running};}
 subscriptions.push(vscode.debug.onDidStartDebugSession(session=>{const runId=session.configuration?.[RUN_MARKER],pending=pendingStarts.get(runId);if(session.type!=='rocketbrain-java'||!pending)return;const record={runId,session,configurationId:pending.configurationId,debug:pending.debug,state:'running',cancelled:pending.cancelled||disposed};active.set(runId,record);pending.resolve(record);refreshTree();}),vscode.debug.onDidTerminateDebugSession(session=>{for(const [id,r]of active)if(r.session===session){active.delete(id);refreshTree();}}));
 async function chooseProject(arg){if(arg?.projectUri||arg?.projectId)return project(arg.projectUri||arg.projectId);const nodeValue=typeof arg==='string'?nodes.get(arg):arg?.id&&nodes.get(arg.id);if(nodeValue)return project(nodeValue.projectId||nodeValue.id);if(!snapshot.projects.length)await refresh();if(snapshot.projects.length===1)return snapshot.projects[0];const chosen=await vscode.window.showQuickPick(snapshot.projects.map(p=>({label:p.name,description:p.tool,project:p})),{title:'Java Projects · Select project'});return chosen?.project;}
 // The builds of the Build menu ask nothing and are shown in the Build tool window. As in IntelliJ IDEA, Maven and plain projects are
 // compiled by the engine itself, and a Gradle project is left to Gradle.
 const compiled=async(answer,token)=>stateOf(await answer,token,builds.reason);
 // An old Lombok breaks off in the compiler of a new JDK, and the build tool says no more than the name of the exception.
 function sayOldLombok(p,text,line){
  if(!/\bjava\.lang\.ExceptionInInitializerError\b/u.test(text)||!snapshot.projects.some(one=>(one.root===p.root||M.inside(p.root,one.root))&&(one.libraries||[]).some(library=>/(?:^|[\\/])lombok-\d[^\\/]*\.jar$/iu.test(library.path||''))))return;
  const version=inspectJdk(toolsOf(p).javaHome)?.major;
  line(`This version of Lombok does not run on ${version?'Java '+version:'this Java'}. Choose another JDK for the build tool, or a newer Lombok.`);
 }
 // folder: only the module that is there. Gradle runs in the root of the build in any case, as with the original.
 async function gradleBuild(p,kind,{token,write,line,gradle},folder){
  let text='',own;
  // The build is that of the scripts as they are now, whether or not the projects were read again since they were edited.
  p={...p,buildFingerprint:M.buildFingerprint(p.root)};
  const both=joinStreams(piece=>{text=(text+piece).slice(-262144);write(piece);own?.write(piece);});
  const options={projectUri:p.uri,allowProjectExecution:true,cancellation:token,onOutput:both.write,
   // The build does without the times where they cannot be written.
   times(version){try{const made=gradleTimes(path.join(tasks.storagePath,'gradle-task-times',M.hash(p.root).slice(0,32)),version);if(own)own.times=made.read;return made.args;}catch(error){output?.appendLine('Gradle task times: '+error.message);return[];}}};
  own=gradle?.();
  // A script that Gradle cannot read ends this search already.
  if(!tasks.isCurrent(p))try{trusted();await tasks.discover(p,options);trusted();refreshTree();both.end();}catch(error){both.end();if(!token.isCancellationRequested&&!own?.hasReason())throw error;if(!token.isCancellationRequested)return'errors';}
  if(token.isCancellationRequested)return'cancelled';
  const {compile}=tasks.compiling(p,folder);
  if(!compile.length)throw M.fail(folder===undefined?'This Gradle project has no task that compiles its classes.':'This Gradle module has no task that compiles its classes.');
  own?.start();
  const result=kind==='rebuild'?await tasks.rebuild(p,{...options,folder}):await tasks.run(p,compile.map(task=>task.id),options);
  both.end();refreshTree();renewal.soon();
  if(result.state==='succeeded'||result.state==='cancelled')return result.state;
  sayOldLombok(p,text,line);return'errors';
 }
 const uncompiled=(build,why='Compiled classes or generated sources are missing: compiling everything again')=>{build.isAnew();build.line(why);};
 async function buildAll(kind){
  if(!snapshot.projects.length)await(java.engineBuilds?.wait(refresh())??refresh());
  // The builds of the outermost projects reach their modules.
  const built=snapshot.projects.filter(one=>!snapshot.projects.some(other=>other.root!==one.root&&M.inside(other.root,one.root)));
  if(!built.length)throw M.fail('There is no Java project to build.');
  const gradle=built.filter(one=>one.tool==='gradle'),own=built.filter(one=>one.tool!=='gradle');
  const answer=await builds.run({kind,whole:true,engine:own.length>0,console:gradle.length>0,steps:!own.length,inside:file=>!gradle.some(one=>M.inside(one.root,placeOf(file))),work:async build=>{
   let state='succeeded';
   if(own.length){
    const names=own.map(one=>one.name).join(', ');
    build.line(kind==='rebuild'?`Deleting the compiled classes and compiling all of ${names}`:`Compiling what has changed in ${names}`);
    state=await compiled(java.buildWorkspace(build.token,{full:kind==='rebuild',onUncompiled:why=>uncompiled(build,why)}),build.token);
   }
   for(const one of gradle){
    if(state==='cancelled')break;
    const next=await gradleBuild(one,kind,build);if(next!=='succeeded')state=next;
   }
   return state;
  }});
  refreshTree();renewal.soon();return answer;
 }
 async function moduleOf(arg){
  if(!snapshot.projects.length)await refresh();
  const given=arg?.resourceUri||arg?.uri||arg,uri=typeof given==='string'?given:given?.scheme?given.toString():given?.projectUri||vscode.window.activeTextEditor?.document.uri.toString();
  let file;try{file=uri&&placeOf(vscode.Uri.parse(uri).fsPath);}catch{/* A row without a file. */}
  const holds=file?snapshot.projects.filter(one=>one.root===file||M.inside(one.root,file)).sort((a,b)=>b.root.length-a.root.length):[];
  const found=holds[0]||(snapshot.projects.length===1?snapshot.projects[0]:undefined);
  if(!found)throw M.fail('Select a file or a folder of a Java module first.');
  return{module:found,file:file&&file!==found.root?file:undefined};
 }
 /** The project at the root of the Gradle build that a module belongs to: Gradle takes the settings of the next folder above that has some. */
 function gradleRootOf(module){
  for(let at=module.root;;at=path.dirname(at)){
   if(['settings.gradle','settings.gradle.kts'].some(name=>fs.existsSync(path.join(at,name))))return snapshot.projects.find(one=>one.tool==='gradle'&&one.root===at)??module;
   if(path.dirname(at)===at)return module;
  }
 }
 // Build Module compiles what has changed. A rebuild, and Recompile for one file, write the classes of the module anew.
 async function buildModule(arg,kind,recompile=false){
  const{module,file}=await moduleOf(arg),gradle=module.tool==='gradle';
  const answer=await builds.run({kind,engine:!gradle,console:gradle,steps:gradle,inside:one=>M.inside(module.root,placeOf(one)),work:async build=>{
   if(gradle)return gradleBuild(gradleRootOf(module),kind,build,module.root);
   build.line(recompile&&file?`Compiling ${path.basename(file)} and the rest of ${module.name} again`:kind==='rebuild'?`Deleting the compiled classes and compiling all of ${module.name}`:`Compiling what has changed in ${module.name}`);
   return compiled(java.buildProjects([module.uri],{full:kind==='rebuild'||recompile,cancellation:build.token,onUncompiled:why=>uncompiled(build,why)}),build.token);
  }});
  refreshTree();renewal.soon();return answer;
 }
 async function chooseConfiguration(arg){const value=typeof arg==='string'?arg:arg?.id;if(value&&configurations().some(c=>c.id===value))return value;const chosen=await vscode.window.showQuickPick(configurations().map(c=>({label:c.name,description:c.mainClass,id:c.id})),{title:'Java Projects · Select run configuration'});return chosen?.id;}
 async function launchConfiguration(arg, debug) {
  if (configurations().length) {
   const configurationId = await chooseConfiguration(arg);
   return configurationId && start({configurationId, debug});
  }
  const setup = await vscode.window.showQuickPick([
   {label: 'Add Java Run Configuration', spring: false},
   {label: 'Configure Spring Boot Run', spring: true}
  ], {title: 'Java Run Configurations', placeHolder: 'Create a configuration to run or debug this project'});
  if (setup) await configureRun(undefined, setup.spring);
 }
 async function chooseRunGroup(){
  const selected=await vscode.window.showQuickPick(configurations().map(entry=>({
   label:entry.name,description:entry.mainClass,configurationId:entry.id
  })),{title:'Run two to four saved configurations in listed order',canPickMany:true});
  return selected&&startRunGroup({configurations:selected});
 }
 const sourceTarget=registerSourceTarget(vscode,{trusted,generation:()=>generation,runGeneration:()=>launchGeneration,
  request(name,args,cancellation){
   const state=java.getState().state;
   if(state&&state!=='running')throw M.fail('Start Java support and import the component before inspecting its source build target.');
   return request(name,args,cancellation);
  },
  getTools:target=>({javaHome:target.javaHome||java.getState().javaHome,gradleHome:config().get('gradleHome'),mavenHome:config().get('mavenHome'),mavenRunnerJavaHome:config().get('mavenRunnerJavaHome','')}),
  executePrepared(prepare,options){
   if(busy)throw M.fail('Finish the current managed Java operation first.');
   return tasks.executePrepared(prepare,options);
  }});
 subscriptions.push(sourceTarget);
 const mavenResolution=registerMavenResolution(vscode,{trusted,ensureProject,generation:()=>generation,
  getTools:p=>({javaHome:p.jdk||java.getState().javaHome,mavenHome:config().get('mavenHome'),mavenRunnerJavaHome:config().get('mavenRunnerJavaHome','')}),
  async chooseProject(arg){
   if(arg){const selected=await chooseProject(arg);if(selected?.tool==='maven')return selected;}
   if(!snapshot.projects.length)await refresh();
   const choices=snapshot.projects.filter(p=>p.tool==='maven');
   const document=vscode.window.activeTextEditor?.document;
   const nearest=document?.uri.scheme==='file'&&choices.filter(p=>M.inside(p.root,placeOf(document.uri.fsPath)))
    .sort((a,b)=>b.root.length-a.root.length)[0];
   if(nearest)return nearest;
   const selected=await vscode.window.showQuickPick(choices.map(p=>({label:p.name,description:p.root,project:p})),
    {title:'Select Imported Maven Project'});
   return selected?.project;
  }
 });
 const sharedRuns=registerSharedRuns(vscode,{
  trusted, generation:()=>generation, roots, getConfiguration:id=>configurations().find(value=>value.id===id),
  findProject:ensureProject,
  async checkTarget(project, blueprint){
   const matches=(await mainClasses({projectUri:project.uri})).filter(value=>value.mainClass===blueprint.mainClass);
   if(matches.length!==1)throw M.fail('Choose a shared run with one observed local main class.');
   const before=blueprint.prelaunch;
   const task=before&&tasks.list(project).find(entry=>entry.tool===before.tool&&entry.name===before.name);
   if(before&&!task)throw M.fail('Discover the shared run’s saved build task in Java Projects first.');
   return {projectName:matches[0].projectName,prelaunchTaskId:task?.id??null};
  },
  save:saveRunConfiguration
 });
 async function configureRun(arg,forSpring=false) {
  const p=await chooseProject(arg);
  if(!p)return;
  const mains=await mainClasses({projectUri:p.uri});
  const picked=await vscode.window.showQuickPick(mains.map(main=>({label:main.mainClass,description:main.projectName,main})),{title:'Java Projects · Main class'});
  if(!picked)return;
  const name=await vscode.window.showInputBox({title:'Run configuration name',value:picked.main.mainClass.split('.').at(-1)});
  if(name===undefined)return;
  const args=await vscode.window.showInputBox({title:'Program arguments',prompt:'Use quotes to keep spaces inside one argument',value:''});
  if(args===undefined)return;
  const jdk=await runtimeReview.choose(p);
  if(!jdk)return;
  const before=await vscode.window.showQuickPick([{label:'JDT incremental build',id:null},...tasks.list(p).map(t=>({label:t.name,description:t.tool,id:t.id}))],{title:'Prelaunch build'});
  if(!before)return;
  const env={};
  for(let i=0;i<M.LIMITS.environment;i++){
   const key=await vscode.window.showInputBox({title:'Environment variable (optional)',prompt:'Leave empty to save. Values go into VS Code Secret Storage.',value:''});
   if(key===undefined)return;
   if(!key)break;
   const value=await vscode.window.showInputBox({title:'Value for '+key,password:true});
   if(value===undefined)return;
   env[key]=value;
  }
  const springBoot=forSpring?await chooseSpringLaunch(vscode.window,trusted):undefined;
  if(forSpring&&!springBoot)return;
  return saveRunConfiguration({projectUri:p.uri,name,mainClass:picked.main.mainClass,projectName:picked.main.projectName,args:M.splitArguments(args),
   vmArgs:jdk.vmArgs,javaHome:jdk.choice.home,prelaunchTaskId:before.id,env,springBoot},()=>runtimeReview.verify(jdk.report,jdk.choice.home,jdk.enablePreview));
 }
 async function changeRuntime(arg) {
  const configurationId=await chooseConfiguration(arg);
  if(!configurationId)return;
  const saved=configurations().find(item=>item.id===configurationId);
  if(!saved)throw M.fail('Choose a saved Java run configuration.');
  const selected=await runtimeReview.choose(await ensureProject(saved.projectUri));
  return selected&&runtimeReview.apply(selected.report,{configurationId,home:selected.choice.home,enablePreview:selected.enablePreview});
 }
 async function revealProjectDependency(value) {
  trusted();
  const item = nodes.get(typeof value === 'string' ? value : value?.id);
  if (!item?.projectDependency) throw M.fail('Choose a current Java project dependency.');
  const target = project(item.projectDependency.id);
  if (!observedOutput(item.projectDependency.output, target.root)) throw M.fail('The Java project output changed. Refresh the Java Projects view.');
  await tree.reveal(nodes.get(target.id), { select: true, focus: true, expand: 1 });
  return { projectId: target.id, projectName: target.name };
 }
 async function revealBuildOutput(value) {
  trusted();
  const item = nodes.get(typeof value === 'string' ? value : value?.id);
  if (item?.kind !== 'output') throw M.fail('Choose a current Java build output.');
  const target = project(item.projectId);
  if (!observedOutput(item.path, target.root)?.exists) throw M.fail('Build the Java project and refresh the Java Projects view first.');
  await vscode.commands.executeCommand('revealInExplorer', vscode.Uri.file(forEditor(item.path)));
  return { path: item.path };
 }
 const handlers={revealProjectDependency,revealBuildOutput,mavenResolution:mavenResolution.command,sourceTarget:sourceTarget.command,refresh:()=>refresh(),resync:async a=>{const p=await chooseProject(a);return p&&resyncProject({projectUri:p.uri,allowProjectExecution:true});},tasks:async a=>{const p=await chooseProject(a);return p&&discoverTasks({projectUri:p.uri,allowProjectExecution:true});},runTask:async a=>{const p=await chooseProject(a);if(!p)return;let list=tasks.list(p);if(!list.length)list=await discoverTasks({projectUri:p.uri,allowProjectExecution:true});const chosen=await vscode.window.showQuickPick(list.map(t=>({label:t.name,description:t.group,task:t})),{title:'Run build task'});return chosen&&runTask({projectUri:p.uri,taskId:chosen.task.id,allowProjectExecution:true});},build:a=>a?buildModule(a,'build'):buildAll('build'),buildModule:a=>buildModule(a,'build'),rebuildModule:a=>buildModule(a,'rebuild'),recompile:a=>buildModule(a,'build',true),configureRun,configureSpringRun:a=>configureRun(a,true),listRunConfigurations:listRunConfigurationsForHeader,selectRunConfiguration,getSelectedRunConfiguration,exportSharedRun:async a=>sharedRuns.exportCommand(await chooseConfiguration(a)),importSharedRun:()=>sharedRuns.importCommand(),startRunGroup:chooseRunGroup,run:a=>launchConfiguration(a,false),debug:a=>launchConfiguration(a,true),stop:()=>stop(),detachSourceIndex:()=>vscode.commands.executeCommand('rocketbrain.java.stopSourceFallback'),deleteRunConfiguration:async a=>{const id=await chooseConfiguration(a);return id&&deleteRunConfiguration(id);},openSource:async a=>{trusted();const n=nodes.get(typeof a==='string'?a:a?.id);if(n?.kind!=='file')throw M.fail('Choose a current Java source file.');M.workspacePath(n.path,roots(),{directory:false});return vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uriInEditor(n.uri)));}};
 handlers.rebuildProject=arg=>arg?buildModule(arg,'rebuild'):buildAll('rebuild');
 handlers.reviewRuntimes=async arg=>{const p=await chooseProject(arg);return p&&runtimeReview.show(p);};
 handlers.changeRuntime=changeRuntime;
 const runAnything = createRunAnything(vscode, { configurations, projects: () => snapshot.projects,
  listTasks: project => tasks.list(project), discoverTasks, runTask, start, configure: () => configureRun() });
 handlers.runAnything = async () => {
  const ticket = generation;
  if (!snapshot.projects.length && java.getState().state === 'running') {
   try { await refresh(); }
   catch (error) { output.appendLine('Run Anything project discovery: ' + error.message); }
  }
  trusted();
  if (ticket === generation) return desktopRunTools
   ? vscode.commands.executeCommand('rocketbrain.desktop.runAnythingDialog') : runAnything.show();
 };
 handlers.runAnythingCatalog = runAnything.catalog;
 handlers.runAnythingExecute = runAnything.executeDesktop;
 handlers.runAnythingDebug = runAnything.debug;
 handlers.runAnythingCurrentFile = runAnything.alt;
 for(const [name,handler]of Object.entries(handlers))subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.workbench.'+name,arg=>track(async()=>{try{trusted();return await handler(arg);}catch(error){output.appendLine('Java Projects: '+error.message);void vscode.window.showErrorMessage('Rocketbrain Java Projects: '+error.message);return null;}})));
 let lastFocusedImport;
 const importer=registerProjectImport(vscode,{java,workspaceRoots:roots,resyncProject,chooseProject,getSnapshot,refresh,
  configuredJdks:()=>config().get('projectJdks',[])||[],output,pendingState:context.globalState,
  onContinuationState:state=>{
   const isSame=isDeepStrictEqual(state??null,importContinuation??null);
   importContinuation=state;if(!isSame)refreshTree();
   const attention=state?.origin==='clone' && ['trust-needed','setup-needed','retry-required',
    'not-discovered','review-required','model-review'].includes(state.state);
   if(!attention)lastFocusedImport=undefined;
   const key=attention ? state.root+'|'+state.state : null;
   if(key && key!==lastFocusedImport && typeof vscode.commands.executeCommand==='function'){
    lastFocusedImport=key;
    void Promise.resolve(vscode.commands.executeCommand('rocketbrain.javaProjects.focus')).catch(error=>
     output.appendLine('Java import view: '+error.message));
   }
  }});
 subscriptions.push(importer);
 subscriptions.push(registerModuleFromExisting(vscode,{workspaceRoots:roots,chooseProject,refresh,
  resyncProject,awaitWorkspaceReset:()=>workspaceReset,configuredJdks:()=>config().get('projectJdks',[])||[],
  java,output}));
 subscriptions.push(registerProjectStructure(vscode,{getSnapshot,refresh,workspaceRoots:roots,java,output,mainClasses,state:context.workspaceState}));
 if(vscode.workspace.onDidChangeWorkspaceFolders)subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(()=>{generation++;linked=undefined;runAnything.close();sharedRuns.clear();mavenResolution.cancel();sourceTarget.clear();snapshot={...snapshot,projects:[]};importContinuation=null;tasks.catalog.clear();refreshTree();workspaceReset=stop().then(async()=>{await onWorkspaceReset?.({ok:true});return true;},async error=>{output.appendLine('Java Projects workspace reset: '+error.message);await onWorkspaceReset?.({ok:false});return false;}).catch(error=>{output.appendLine('Java Projects workspace reset callback: '+error.message);return false;});}));
 const mixed=registerMixedJvmWorkbench(vscode,{trusted,java,ensureProject,getProjects:()=>snapshot.projects,
   refreshProjects:()=>refresh(),discoverTasks,runTask,track});
 subscriptions.push(mixed);
 refreshTree();let disposing;return{onDidChange:changed.event,onReload,placeOf,canReload:()=>!busy&&!tasks.running&&!reloads&&java.getState?.().state==='running'&&!java.getState().indexingPending,projectSdk:()=>java.projectSdks?.current?.()||'',
  sourceFallbackDetached:()=>importer.sourceFallbackDetached(),awaitWorkspaceReset:()=>workspaceReset,
  storeRunConfiguration,readRunConfiguration,buildTools:()=>({mavenHome:config().get('mavenHome'),gradleHome:config().get('gradleHome'),
   mavenRunnerJavaHome:config().get('mavenRunnerJavaHome',''),jdks:(config().get('projectJdks',[])||[]).filter(item=>item?.path)}),
  setConfigurationRunner(run){configurationRunner=run;return{dispose(){if(configurationRunner===run)configurationRunner=undefined;}};},
  runConfigurationForSession:session=>[...active.values()].find(record=>record.session===session)?.configurationId,
  sourceTarget:{inspect:options=>track(()=>sourceTarget.inspect(options)),
  show:(id,cancellation)=>track(()=>sourceTarget.show(id,cancellation)),openBuild:(id,index,cancellation)=>track(()=>sourceTarget.openBuild(id,index,cancellation)),
  reviewGradleModel:(id,options)=>track(()=>sourceTarget.reviewGradleModel(id,options)),
  observeGradleModel:(id,options)=>track(()=>sourceTarget.observeGradleModel(id,options)),
  listMavenExecutions:(id,cancellation)=>track(()=>sourceTarget.listMavenExecutions(id,cancellation)),
  openMavenExecution:(id,executionId,cancellation)=>track(()=>sourceTarget.openMavenExecution(id,executionId,cancellation)),
  reviewBuild:(id,options)=>track(()=>sourceTarget.reviewBuild(id,options)),runBuild:(id,options)=>track(()=>sourceTarget.runBuild(id,options))},mavenResolution:{inspect:options=>track(()=>mavenResolution.inspect(options)),
  openPom:(id,node,kind)=>track(()=>mavenResolution.openPom(id,node,kind)),showReport:(id,node)=>track(()=>mavenResolution.showReport(id,node))},mixedJvm:{buildAndIndex:options=>track(()=>mixed.buildAndIndex(options)),definition:options=>track(()=>mixed.definition(options)),run:options=>track(()=>mixed.run(options))},refresh:options=>track(()=>refresh(options)).then(forEditor),getSnapshot:()=>forEditor(getSnapshot()),hasActiveRunsOrTasks:()=>Boolean(busy||tasks.running||active.size||pendingStarts.size||compound),mainClasses,resyncProject:options=>track(()=>resyncProject(options)).then(forEditor),discoverTasks:options=>track(()=>discoverTasks(options)),runTask:options=>track(()=>runTask(options)),saveRunConfiguration:options=>track(()=>saveRunConfiguration(options)),reviewModuleRuntimes:options=>track(()=>runtimeReview.inspect(options)),applyRuntimeChoice:(report,options)=>track(()=>runtimeReview.apply(report,options)),exportSharedRun:options=>track(()=>sharedRuns.exportSharedRun(options)),reviewSharedRun:options=>track(()=>sharedRuns.reviewSharedRun(options)),applySharedRun:options=>track(()=>sharedRuns.applySharedRun(options)),listRunConfigurations:()=>structuredClone(configurations().map(publicConfiguration)),deleteRunConfiguration:id=>track(()=>deleteRunConfiguration(id)),start:options=>track(()=>start(options)),startRunGroup:options=>track(()=>startRunGroup(options)),stop:options=>track(()=>stop(options)),getTreeChildren:id=>structuredClone(id?nodes.get(id)?.children||[]:treeRoots),async dispose(){if(disposing)return disposing;disposed=true;generation++;runAnything.dispose();sharedRuns.clear();disposing=(async()=>{await mavenResolution.dispose();await stop();await tasks.dispose();for(const cancel of [...waits])cancel();await Promise.allSettled([...operations]);for(const s of subscriptions)s.dispose();})();return disposing;}};}
module.exports={registerJavaWorkbench,CONFIG_KEY,SELECTED_CONFIG_KEY,SECRET_PREFIX,RUN_MARKER,COMMANDS,IMPORT_BUDGET_MS};
