'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {test} = require('node:test');
const M = require('../src/java/workbench-model');
const {buildWindowModel} = require('../src/java/build-tool-window-model');
const {registerBuildToolWindows, command} = require('../src/java/build-tool-windows-vscode');
const {registerJavaWorkbench} = require('../src/java/workbench');
const {pluginName, registerMavenView} = require('../src/java/maven-window');
const workbenchFixture = require('./java-workbench-fixture');

function fixture(t) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(),'rb-build-tools-'));
  const workspace = path.join(parent,'workspace'), maven = path.join(workspace,'service');
  const gradle = path.join(workspace,'client');
  fs.mkdirSync(maven,{recursive:true}); fs.mkdirSync(gradle,{recursive:true});
  fs.writeFileSync(path.join(maven,'pom.xml'),`<project><modelVersion>4.0.0</modelVersion>
    <profiles><profile><id>local</id></profile></profiles>
    <build><plugins><plugin><groupId>org.apache.maven.plugins</groupId>
    <artifactId>maven-compiler-plugin</artifactId><version>3.13.0</version>
    <executions><execution><goals><goal>compile</goal></goals></execution></executions>
    </plugin></plugins></build></project>`);
  fs.writeFileSync(path.join(gradle,'build.gradle'),"plugins { id 'java' }");
  t.after(() => {
    assert.equal(path.dirname(parent),os.tmpdir());
    assert.match(path.basename(parent),/^rb-build-tools-/);
    fs.rmSync(parent,{recursive:true,force:true});
  });
  const project = (root,tool) => ({id:tool+'-project',uri:pathToFileURL(root).href,
    root,name:path.basename(root),tool,buildFingerprint:M.buildFingerprint(root),
    libraries:[{id:tool+'-lib',name:tool+'-library.jar',path:path.join(parent,'cache',tool+'-library.jar'),kind:'classpath'}]});
  const projects = [project(maven,'maven'),project(gradle,'gradle')];
  const tasks = new Map();
  const calls = {refresh:[],reload:[],discover:[],run:[],inspect:[],show:[],open:[],warnings:[],errors:[],folderUpdates:[]};
  const workbench = {
    getSnapshot(){return {projects:structuredClone(projects)};},
    getTreeChildren(id){const entries=tasks.get(id)||[];return [{id:id+':tasks',kind:'group',children:entries}];},
    async refresh(options){calls.refresh.push(options);return this.getSnapshot();},
    async resyncProject(options){calls.reload.push(options);return this.getSnapshot();},
    async discoverTasks(options){calls.discover.push(options);
      const tool=projects.find(item=>item.uri===options.projectUri).tool;
      const result=[{id:tool+'-task',kind:'task',tool,name:tool==='gradle'?':test':'test',group:'verification',description:'Run tests'}];
      tasks.set(tool+'-project',result);return result;},
    async runTask(options){calls.run.push(options);return {state:'succeeded'};},
    mavenResolution:{async inspect(options){calls.inspect.push(options);return {id:'review-1'};},
      async showReport(id){calls.show.push(id);}}
  };
  const handlers = new Map(), views = new Map(), answers = [], selectedFiles = [];
  const stored = new Map(), context = {workspaceState:{
    get(key,fallback){return stored.has(key) ? structuredClone(stored.get(key)) : fallback;},
    async update(key,value){stored.set(key,structuredClone(value));}
  }};
  class EventEmitter {listeners=[];event=fn=>{this.listeners.push(fn);return {dispose(){}};};
    fire(value){for(const listener of this.listeners)listener(value);}dispose(){this.listeners=[];}}
  const vscode = {EventEmitter,TreeItem:class {constructor(label,state){this.label=label;this.collapsibleState=state;}},
    TreeItemCollapsibleState:{None:0,Collapsed:1,Expanded:2},Uri:{file(file){return {scheme:'file',fsPath:file,
      toString(){return pathToFileURL(file).href;}};}},
    ProgressLocation:{Notification:15},
    workspace:{isTrusted:true,workspaceFolders:[{uri:{scheme:'file',fsPath:workspace,
      toString:()=>pathToFileURL(workspace).href},name:'workspace'}],
      updateWorkspaceFolders(index,count,...folders){calls.folderUpdates.push({index,count,folders});
        this.workspaceFolders.splice(index,count,...folders);return true;},
      async openTextDocument(uri){calls.open.push(uri);return {uri};}},
    window:{createTreeView(id,{treeDataProvider}){const expanded=new EventEmitter(),collapsed=new EventEmitter(),view={selection:[],provider:treeDataProvider,
      onDidExpandElement:expanded.event,onDidCollapseElement:collapsed.event,open(element){expanded.fire({element});},shut(element){collapsed.fire({element});},
      async reveal(node){this.revealed=node;},dispose(){}};views.set(id,view);return view;},
      async showQuickPick(items){return items[0];},
      async showOpenDialog(){return selectedFiles.length ? selectedFiles.shift() : undefined;},
      async showWarningMessage(message,_options,choice){calls.warnings.push(message);return answers.length?answers.shift():choice;},
      async showErrorMessage(message){calls.errors.push(message);},
      async showTextDocument(document){return document;},
      async withProgress(_options,run){return run({}, {isCancellationRequested:false});}},
    commands:{registerCommand(id,handler){handlers.set(id,handler);return {dispose(){handlers.delete(id);}};}}};
  const service=registerBuildToolWindows(vscode,workbench,{appendLine(){}},context);
  return {parent,workspace,maven,gradle,projects,tasks,calls,workbench,handlers,views,answers,selectedFiles,vscode,
    context,stored,service};
}

function twoMavenFixture(t) {
  const f=fixture(t), second=path.join(f.workspace,'service-two');
  fs.mkdirSync(second);
  fs.writeFileSync(path.join(second,'pom.xml'),'<project><modelVersion>4.0.0</modelVersion></project>');
  f.projects.push({id:'maven-project-two',uri:pathToFileURL(second).href,root:second,
    name:'service-two',tool:'maven',buildFingerprint:M.buildFingerprint(second),libraries:[]});
  f.service.refreshView();
  return {f,second};
}

test('Maven and Gradle have separate project trees with observed lifecycle, profiles, tasks and dependencies',t => {
  const f = fixture(t);
  const maven = f.service.getModel('maven'), gradle = f.service.getModel('gradle');
  assert.equal(maven.roots.length,1); assert.equal(gradle.roots.length,1);
  assert.deepEqual(maven.roots[0].children.map(item=>item.label),['Lifecycle','Plugins','Profiles','Dependencies']);
  assert.equal(maven.roots[0].children.find(item=>item.label==='Lifecycle').children.some(item=>item.taskName==='compile'),true);
  const plugins=maven.roots[0].children.find(item=>item.label==='Plugins').children;
  assert.deepEqual([plugins[0].label,plugins[0].detail,plugins[0].children[0].label],['compiler','(org.apache.maven.plugins:maven-compiler-plugin:3.13.0)','compiler:compile']);
  assert.equal(plugins[0].children[0].taskName.endsWith(':compile'),true);
  assert.deepEqual(maven.roots[0].children.find(item=>item.label==='Profiles').children.map(item=>item.label),['local']);
  assert.equal(maven.roots[0].children.find(item=>item.label==='Dependencies').children[0].label,'maven-library.jar');
  assert.deepEqual(gradle.roots[0].children.map(item=>item.label),['Run Configurations','Tasks','Dependencies']);
  assert.equal(gradle.roots[0].children.find(item=>item.label==='Tasks').children[0].kind,'loadTasks');
  assert.ok(f.handlers.has(command('maven','reloadAll')));
  assert.ok(f.handlers.has(command('gradle','runTask')));
  f.service.dispose();
});

test('the rows that were opened are open again after a build file was saved',t => {
  const f=fixture(t), {provider,open,shut}=f.views.get('rocketbrain.mavenProjects'), save=text => fs.writeFileSync(path.join(f.maven,'pom.xml'),text);
  const rows=()=>{const [root]=provider.getChildren();return [root,...provider.getChildren(root)];}, row=label=>rows().find(item=>item.label===label);
  const states=()=>rows().map(item=>[item.label,provider.getTreeItem(item).collapsibleState]);
  assert.deepEqual(states(),[['service',1],['Lifecycle',1],['Plugins',1],['Profiles',1],['Dependencies',1]]);
  for (const label of ['service','Lifecycle','Profiles','Dependencies']) open(row(label));
  // Saved, and a moment later the projects are read again: until then nothing is known of the build.
  const read=()=>{f.projects[0].buildFingerprint=M.buildFingerprint(f.maven);f.service.refreshView();};
  save(fs.readFileSync(path.join(f.maven,'pom.xml'),'utf8')+'\n'); f.service.refreshView();
  assert.deepEqual(states(),[['service',2],['Refresh the Java project model',0]]); read();
  assert.deepEqual(states(),[['service',2],['Lifecycle',2],['Plugins',1],['Profiles',2],['Dependencies',2]]);
  // One that was closed stays so, and one that has nothing left to show has no arrow.
  shut(row('Lifecycle')); save('<project><modelVersion>4.0.0</modelVersion></project>'); f.service.refreshView(); read();
  assert.deepEqual(states(),[['service',2],['Lifecycle',1],['Plugins',0],['Dependencies',2]]);
  f.service.dispose();
});

// A parent with two modules, one of which takes its name, its version or both from elsewhere.
function shopFixture(t) {
  const f=fixture(t), roots={};
  for (const [name,folder,text] of [
    ['shop','shop','<artifactId>shop-parent</artifactId><name>Shop</name><version>1.0</version><modules><module>core</module><module>web/pom.xml</module><module>${nowhere}</module></modules>'],
    ['core','shop/core','<parent><artifactId>shop-parent</artifactId><version>1.0</version></parent><artifactId>core</artifactId><name>The ${project.artifactId}</name>'],
    ['web','shop/web','<artifactId>web</artifactId><name>${unknown}</name><version>${rev}</version><properties><rev>${next}</rev><next>2.1</next></properties>'],
  ]) {
    const root=roots[name]=path.join(f.workspace,...folder.split('/')); fs.mkdirSync(root,{recursive:true});
    fs.writeFileSync(path.join(root,'pom.xml'),`<project><modelVersion>4.0.0</modelVersion>${text}</project>`);
    f.projects.push({id:name,uri:pathToFileURL(root).href,root,name:'engine-'+name,tool:'maven',libraries:[]});
  }
  for (const project of f.projects) project.buildFingerprint=M.buildFingerprint(project.root);
  f.service.refreshView();
  const seen=node=>node.children.some(item=>item.kind==='project')?[node.label,...node.children.filter(item=>item.kind==='project').map(seen)]:node.label;
  return {...f,roots,seen:()=>f.service.getModel('maven').roots.map(seen),choose:name=>f.handlers.get('rocketbrain.java.maven.option.'+name)(),
    nodeOf:name=>[...f.service.getModel('maven').nodes.values()].find(node=>node.kind==='project'&&node.root===roots[name])};
}

test('the Maven window groups modules and shows names, artifacts, versions and ignored projects as chosen',async t => {
  const f=shopFixture(t);
  assert.deepEqual(f.seen(),['service',['Shop','The core','web']]);
  await f.choose('version'); assert.deepEqual(f.seen(),['service',['Shop:1.0','The core:1.0','web:2.1']]);
  await f.choose('artifact'); assert.deepEqual(f.seen(),['service',['shop-parent:1.0','core:1.0','web:2.1']]);
  await f.choose('version'); await f.choose('group'); assert.deepEqual(f.seen(),['core','service (root)','shop-parent (root)','web']);
  await f.choose('group'); await f.choose('artifact');
  // Nine phases, or all of Maven.
  const phases=()=>f.nodeOf('shop').children.find(item=>item.label==='Lifecycle').children.map(item=>item.label);
  assert.deepEqual(phases().toSorted(),['clean','compile','deploy','install','package','site','test','validate','verify']);
  await f.choose('basic'); assert.ok(phases().length>20&&phases().includes('process-resources')); await f.choose('basic');

  // An ignored project is grey, and its module stays where it is hidden.
  assert.equal(await f.handlers.get(command('maven','ignore'))(f.nodeOf('shop')),true);
  const item=()=>f.views.get('rocketbrain.mavenProjects').provider.getTreeItem(f.nodeOf('shop'));
  assert.equal(item().contextValue,'rocketbrainBuildTool.maven.project.ignored'); assert.deepEqual(f.seen(),['service',['Shop','The core','web']]);
  await f.choose('ignored'); assert.deepEqual(f.seen(),['service','The core','web']);
  assert.deepEqual(f.stored.get('rocketbrain.java.maven.view.v1'),{group:true,ignored:false,basic:true,artifact:false,version:false,roots:[f.roots.shop]});
  // The choices are those of the project: another start reads them again.
  const marks=new Map(), again=registerMavenView({commands:{registerCommand:()=>({dispose(){}}),executeCommand:async(_set,key,value)=>{marks.set(key,value);}},window:{}},f.context,()=>{});
  assert.equal(again.isIgnored(f.roots.shop),true); assert.equal(again.isIgnored(f.roots.web),false); assert.deepEqual([...marks],[['group',true],['ignored',false],['basic',true],['artifact',false],['version',false]].map(([name,isOn])=>['rocketbrain.java.maven.option.'+name,isOn]));
  await f.choose('ignored'); await f.handlers.get(command('maven','unignore'))(f.nodeOf('shop')); assert.equal(item().contextValue,'rocketbrainBuildTool.maven.project');
  f.service.dispose();
});

test('Sync leaves ignored Maven projects out',async t => {
  const {f,second}=twoMavenFixture(t), nodeOf=root=>[...f.service.getModel('maven').nodes.values()].find(node=>node.kind==='project'&&node.root===root);
  await f.handlers.get(command('maven','ignore'))(nodeOf(second)); f.answers.push('Reload All');
  await f.handlers.get(command('maven','reloadAll'))(); assert.deepEqual(f.calls.reload.map(item=>item.projectUri),[pathToFileURL(f.maven).href]); assert.match(f.calls.warnings[0],/^Reload the Maven project service\?/u);
  f.calls.reload.length=0; await f.service.loadChanged([{tool:'maven',root:second}]); assert.deepEqual(f.calls.reload,[]);
  await f.handlers.get(command('maven','ignore'))(nodeOf(f.maven)); assert.equal(await f.handlers.get(command('maven','reloadAll'))(),null);
  f.service.dispose();
});

test('the plugins of Maven have the short names of their goals',() => {
  assert.deepEqual(['org.apache.maven.plugins:maven-clean-plugin:3.2.0','org.springframework.boot:spring-boot-maven-plugin:3.4.0','org.codehaus.mojo:flatten:1.0','odd'].map(pluginName),['clean','spring-boot','flatten','odd']);
});

test('reload binds the reviewed descriptor and fingerprint; Gradle discovery and task execution require explicit actions',async t => {
  const f = fixture(t), maven=f.service.getModel('maven').roots[0], gradle=f.service.getModel('gradle').roots[0];
  await f.service.reloadOne('maven',maven);
  assert.equal(f.calls.reload.length,1);
  assert.equal(f.calls.reload[0].expectedModel,'maven');
  assert.equal(f.calls.reload[0].expectedFingerprint,f.projects[0].buildFingerprint);
  assert.equal(f.calls.reload[0].expectedModuleFingerprint,undefined);
  assert.equal(f.calls.reload[0].configurationFile,path.join(f.maven,'pom.xml'));
  assert.equal(f.calls.discover.length,0);
  await f.service.reloadAll('maven');
  assert.equal(f.calls.reload.length,2);
  await f.handlers.get(command('gradle','discoverTasks'))(f.service.getModel('gradle').roots[0]);
  assert.equal(f.calls.discover[0].allowProjectExecution,true);
  assert.match(f.calls.warnings.at(-1),/evaluates this project's build scripts/);
  const observed=f.service.getModel('gradle').roots[0].children.find(item=>item.label==='Tasks').children[0].children[0];
  assert.equal(observed.taskName,':test');
  await f.handlers.get(command('gradle','runTask'))(observed);
  assert.deepEqual(f.calls.run.map(item=>item.taskId),['gradle-task']);
  assert.equal(f.service.getModel('gradle').roots[0].children[0].children[0].taskName,':test');
  f.service.dispose();
});

test('cancelled reload and discovery perform no project execution; changed files block old task actions but can be reloaded',async t => {
  const f = fixture(t);
  f.answers.push(undefined,undefined);
  assert.equal(await f.service.reloadOne('maven',f.service.getModel('maven').roots[0]),null);
  assert.equal(await f.service.discover('gradle',f.service.getModel('gradle').roots[0]),null);
  assert.equal(f.calls.reload.length,0);assert.equal(f.calls.discover.length,0);
  const old=f.service.getModel('maven').roots[0];
  const oldTask=old.children.find(item=>item.label==='Lifecycle').children.find(item=>item.taskName==='test');
  fs.appendFileSync(path.join(f.maven,'pom.xml'),'\n<!-- changed -->');
  await assert.rejects(f.service.runTask('maven',oldTask),/Build files changed/);
  assert.equal(f.calls.run.length,0);
  f.service.refreshView();
  assert.equal(f.service.getModel('maven').roots[0].children[0].kind,'stale');
  const current=f.service.getModel('maven').roots[0];
  await f.service.reloadOne('maven',current);
  assert.equal(f.calls.reload.length,1);
  assert.equal(f.calls.reload[0].expectedFingerprint,M.buildFingerprint(f.maven));
  assert.match(f.calls.warnings.at(-1),/Build files changed since the Java model was observed/);
  await f.service.reloadAll('maven');
  assert.equal(f.calls.reload.length,2);
  f.service.dispose();
});

test('Gradle reload reviews edited build files and rejects a second edit during confirmation',async t => {
  const f = fixture(t), file=path.join(f.gradle,'build.gradle');
  fs.appendFileSync(file,"\nrepositories { mavenCentral() }");
  f.service.refreshView();
  const project=f.service.getModel('gradle').roots[0];
  assert.equal(project.children[0].kind,'stale');
  const oldPrompt=f.vscode.window.showWarningMessage;
  f.vscode.window.showWarningMessage=async (...args) => {
    const choice=await oldPrompt(...args);
    fs.appendFileSync(file,"\n// edited again");
    return choice;
  };
  await assert.rejects(f.service.reloadOne('gradle',project),/reviewed build descriptor or module graph changed/);
  assert.equal(f.calls.reload.length,0);
  f.vscode.window.showWarningMessage=oldPrompt;
  await f.service.reloadOne('gradle',project);
  assert.equal(f.calls.reload.length,1);
  assert.equal(f.calls.reload[0].expectedFingerprint,M.buildFingerprint(f.gradle));
  assert.equal(f.calls.reload[0].expectedDescriptorDigest,M.hash(fs.readFileSync(file,'utf8')));
  f.vscode.window.showWarningMessage=async (...args) => {
    const choice=await oldPrompt(...args);
    if (choice==='Reload All') fs.appendFileSync(file,"\n// changed during reload all");
    return choice;
  };
  await assert.rejects(f.service.reloadAll('gradle'),/reviewed build descriptor or module graph changed/);
  assert.equal(f.calls.reload.length,1);
  f.service.dispose();
});

test('Sync Changes loads the projects of changed build files without a question, a Gradle build as a whole',async t => {
  const {f,second}=twoMavenFixture(t), core=path.join(f.gradle,'core');
  fs.mkdirSync(core); fs.writeFileSync(path.join(core,'build.gradle'),"plugins { id 'java-library' }");
  f.projects.push({id:'gradle-core',uri:pathToFileURL(core).href,root:core,name:'core',tool:'gradle',buildFingerprint:M.buildFingerprint(core),libraries:[]});
  f.service.refreshView();
  fs.appendFileSync(path.join(second,'pom.xml'),'\n<!-- edited -->'); fs.appendFileSync(path.join(core,'build.gradle'),'\n// edited');
  assert.equal(await f.service.loadChanged([{tool:'maven',root:second},{tool:'gradle',root:core}]),true);
  assert.deepEqual(f.calls.reload.map(item=>[item.projectUri,item.allowProjectExecution]),[[f.projects[2].uri,true],[f.projects[1].uri,true]]);
  assert.equal(f.calls.reload[0].expectedFingerprint,M.buildFingerprint(second)); assert.deepEqual(f.calls.warnings,[]); assert.deepEqual(f.calls.errors,[]);
  // One that can't be loaded says why, and the others are loaded all the same.
  const resync=f.workbench.resyncProject; f.workbench.resyncProject=async options=>{if(options.projectUri===f.projects[2].uri)throw Error('Not today.');return resync.call(f.workbench,options);};
  assert.equal(await f.service.loadChanged([{tool:'maven',root:second},{tool:'gradle',root:f.gradle}]),false);
  assert.equal(f.calls.reload.length,3); assert.deepEqual(f.calls.errors,['Maven: Not today.']);
  // A build file that is written again in the meantime is no failure: it is loaded once more or the bar is back.
  f.workbench.resyncProject=async () => {throw Object.assign(Error('The build files changed during import.'),{isChangedMeanwhile:true});};
  assert.equal(await f.service.loadChanged([{tool:'maven',root:second}]),false); assert.deepEqual(f.calls.errors,['Maven: Not today.']);
  f.service.dispose();
});

test('Reload All continues across two edited Maven projects after the first project refreshes the tree',async t => {
  const {f,second}=twoMavenFixture(t);
  for (const root of [f.maven,second]) fs.appendFileSync(path.join(root,'pom.xml'),'\n<!-- edited -->');
  f.service.refreshView();
  f.workbench.resyncProject=async options => {
    f.calls.reload.push(options);
    const project=f.projects.find(item=>item.uri===options.projectUri);
    project.buildFingerprint=M.buildFingerprint(project.root);
    return f.workbench.getSnapshot();
  };
  await f.service.reloadAll('maven');
  assert.deepEqual(f.calls.reload.map(item=>item.projectUri),[f.projects[0].uri,f.projects[2].uri]);
  assert.equal(f.calls.reload[0].expectedFingerprint,M.buildFingerprint(f.maven));
  assert.equal(f.calls.reload[1].expectedFingerprint,M.buildFingerprint(second));
  f.service.dispose();
});

test('Reload All does not run a second Maven project changed during the first resync',async t => {
  const {f,second}=twoMavenFixture(t);
  for (const root of [f.maven,second]) fs.appendFileSync(path.join(root,'pom.xml'),'\n<!-- reviewed edit -->');
  const secondFingerprint=M.buildFingerprint(second);
  f.service.refreshView();
  f.workbench.resyncProject=async options => {
    f.calls.reload.push(options);
    if (f.calls.reload.length===1) fs.appendFileSync(path.join(second,'pom.xml'),'\n<!-- later edit -->');
    const project=f.projects.find(item=>item.uri===options.projectUri);
    project.buildFingerprint=M.buildFingerprint(project.root);
    return f.workbench.getSnapshot();
  };
  await assert.rejects(f.service.reloadAll('maven'),/reviewed build descriptor or module graph changed/);
  assert.equal(f.calls.reload.length,1);
  assert.notEqual(M.buildFingerprint(second),secondFingerprint);
  f.service.dispose();
});

test('Maven dependency action opens its reviewed resolution report; Gradle dependency action selects imported classpath',async t => {
  const f = fixture(t);
  const maven=f.service.getModel('maven').roots[0];
  const report=await f.service.dependencies('maven',maven);
  assert.equal(report.id,'review-1');
  assert.equal(f.calls.inspect[0].allowProjectExecution,true);
  assert.deepEqual(f.calls.show,['review-1']);
  const gradle=f.service.getModel('gradle').roots[0];
  await f.service.dependencies('gradle',gradle);
  assert.equal(f.calls.inspect.length,1);
  assert.equal(f.views.get('rocketbrain.gradleProjects').revealed.label,'Dependencies');
  await f.service.openBuildFile('maven',maven);
  assert.equal(f.calls.open[0].fsPath,path.join(f.maven,'pom.xml'));
  f.service.dispose();
});

test('the separate Maven view reads the real Java workbench project snapshot and task tree',async t => {
  const project=workbenchFixture.fixture(t,{tool:'maven'}), host=workbenchFixture.fakeVscode(project);
  const workbench=registerJavaWorkbench(host.context,host.vscode,host.java,host.output,{runner:host.runner});
  await workbench.refresh();
  const windows=registerBuildToolWindows(host.vscode,workbench,host.output);
  const root=windows.getModel('maven').roots[0];
  assert.equal(root.label,'workspace');
  assert.deepEqual(root.children.slice(0,2).map(node=>node.label),['Lifecycle','Plugins']);
  assert.equal(root.children[0].children.some(node=>node.taskName==='test'),true);
  assert.equal(windows.getModel('gradle').roots.length,0);
  windows.dispose();
  await workbench.dispose();
});

test('edited Maven POM reaches the Java resync service through the Reload Project view action',async t => {
  const project=workbenchFixture.fixture(t,{tool:'maven'}), host=workbenchFixture.fakeVscode(project);
  const request=host.java.requestWorkspaceCommand;
  host.java.requestWorkspaceCommand=async (name,args,...rest) => {
    const value=await request(name,args,...rest);
    return name==='java.project.getSettings'
      ? {...value,'org.eclipse.jdt.ls.core.natureIds':['org.eclipse.m2e.core.maven2Nature']}
      : value;
  };
  host.vscode.window.showWarningMessage=async (_message,_options,action)=>action;
  const workbench=registerJavaWorkbench(host.context,host.vscode,host.java,host.output,{runner:host.runner});
  t.after(()=>workbench.dispose());
  await workbench.refresh();
  const windows=registerBuildToolWindows(host.vscode,workbench,host.output);
  t.after(()=>windows.dispose());
  fs.appendFileSync(path.join(project.root,'pom.xml'),'\n<!-- new dependency review -->');
  windows.refreshView();
  const root=windows.getModel('maven').roots[0];
  assert.equal(root.children[0].kind,'stale');
  await windows.reloadOne('maven',root);
  assert.equal(host.requests.filter(item=>item.name==='java.project.changeImportedProjects').length,1);
  assert.equal(workbench.getSnapshot().projects[0].buildFingerprint,M.buildFingerprint(project.root));
});

function secondGradleRoot(f) {
  const root=path.join(f.parent,'independent-gradle');
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root,'settings.gradle'),"rootProject.name = 'independent-gradle'\n");
  fs.writeFileSync(path.join(root,'build.gradle'),"plugins { id 'java' }\n");
  return {root,file:path.join(root,'build.gradle')};
}

test('Gradle Link Project adds a reviewed independent root and shows both observed builds after reopening the view',async t => {
  const f=fixture(t), second=secondGradleRoot(f), original=M.buildFingerprint(second.root);
  const oldWarning=f.vscode.window.showWarningMessage;
  f.vscode.window.showWarningMessage=async (...args) => {
    assert.equal(f.calls.folderUpdates.length,0);
    assert.equal(f.calls.reload.length,0);
    return oldWarning(...args);
  };
  f.workbench.resyncProject=async options => {
    f.calls.reload.push(options);
    assert.equal(f.vscode.workspace.workspaceFolders.length,2);
    assert.equal(options.allowProjectExecution,true);
    assert.equal(options.expectedDescriptorDigest,M.hash(fs.readFileSync(second.file,'utf8')));
    f.projects.push({id:'gradle-independent',uri:pathToFileURL(second.root).href,root:second.root,
      name:path.basename(second.root),tool:'gradle',buildFingerprint:M.buildFingerprint(second.root),libraries:[]});
    return f.workbench.getSnapshot();
  };
  f.selectedFiles.push([f.vscode.Uri.file(second.file)]);
  const linked=await f.handlers.get(command('gradle','linkProject'))();
  assert.equal(linked.status,'linked');
  assert.deepEqual(f.service.getModel('gradle').roots.map(item=>item.root),[f.gradle,second.root]);
  assert.equal(f.calls.folderUpdates.length,1);
  assert.match(f.calls.warnings.at(-1),/Import Module from Gradle/);
  assert.equal(M.buildFingerprint(second.root),original);
  assert.equal(f.calls.reload.length,1);
  f.service.dispose();
  const reopened=registerBuildToolWindows(f.vscode,f.workbench,{appendLine(){}});
  assert.deepEqual(reopened.getModel('gradle').roots.map(item=>item.root),[f.gradle,second.root]);
  await assert.rejects(reopened.linkProject('gradle',{fsPath:second.file}),/already linked/);
  assert.equal(f.calls.folderUpdates.length,1);
  assert.equal(f.calls.reload.length,1);
  reopened.dispose();
});

test('Gradle Unlink keeps source files, removes only the reviewed secondary folder, and Relink imports it again',async t => {
  const f=fixture(t), second=secondGradleRoot(f), source=fs.readFileSync(second.file);
  const update=f.vscode.workspace.updateWorkspaceFolders.bind(f.vscode.workspace);
  f.vscode.workspace.updateWorkspaceFolders=(index,count,...entries) => {
    const changed=update(index,count,...entries);
    if (changed && count) f.projects.splice(f.projects.findIndex(item=>item.root===second.root),1);
    return changed;
  };
  f.workbench.resyncProject=async options => {
    f.calls.reload.push(options);
    assert.equal(fs.realpathSync.native(options.projectUri).toLowerCase(),
      fs.realpathSync.native(second.root).toLowerCase());
    f.projects.push({id:'gradle-independent',uri:pathToFileURL(second.root).href,root:second.root,
      name:path.basename(second.root),tool:'gradle',buildFingerprint:M.buildFingerprint(second.root),libraries:[]});
    return f.workbench.getSnapshot();
  };
  assert.equal((await f.service.linkProject('gradle',{fsPath:second.file})).status,'linked');
  const selected=f.service.getModel('gradle').roots.find(item=>item.root===second.root);
  f.answers.push(undefined);
  assert.equal(await f.service.unlinkProject('gradle',selected),null);
  assert.equal(f.vscode.workspace.workspaceFolders.length,2);
  assert.equal(f.calls.folderUpdates.length,1);
  const unlinked=await f.handlers.get(command('gradle','unlinkProject'))(selected);
  assert.equal(unlinked.status,'unlinked');
  assert.equal(unlinked.affectedProjects,1);
  assert.deepEqual(f.calls.folderUpdates.at(-1),{index:1,count:1,folders:[]});
  assert.equal(f.vscode.workspace.workspaceFolders.length,1);
  assert.deepEqual(f.service.getModel('gradle').roots.map(item=>item.root),[f.gradle]);
  assert.deepEqual(fs.readFileSync(second.file),source);
  assert.equal(f.calls.reload.length,1,'unlink does not execute the build');
  assert.deepEqual(f.stored.get('rocketbrain.java.gradle.recentlyUnlinked.v1'),
    [{root:second.root,file:second.file}]);
  f.service.dispose();
  const reopened=registerBuildToolWindows(f.vscode,f.workbench,{appendLine(){}},f.context);
  const relinked=await reopened.relinkProject('gradle');
  assert.equal(relinked.status,'linked');
  assert.equal(f.vscode.workspace.workspaceFolders.length,2);
  assert.deepEqual(reopened.getModel('gradle').roots.map(item=>item.root),[f.gradle,second.root]);
  assert.equal(f.calls.reload.length,2);
  assert.deepEqual(f.stored.get('rocketbrain.java.gradle.recentlyUnlinked.v1'),[]);
  reopened.dispose();
});

test('Gradle Unlink refuses the original workspace root and stale review without changing folders',async t => {
  const f=fixture(t), second=secondGradleRoot(f);
  await assert.rejects(f.service.unlinkProject('gradle',f.service.getModel('gradle').roots[0]),
    /separate Gradle workspace folder/);
  f.vscode.workspace.workspaceFolders.push({uri:f.vscode.Uri.file(second.root),name:'second'});
  f.projects.push({id:'gradle-independent',uri:pathToFileURL(second.root).href,root:second.root,
    name:path.basename(second.root),tool:'gradle',buildFingerprint:M.buildFingerprint(second.root),libraries:[]});
  f.service.refreshView();
  const selected=f.service.getModel('gradle').roots.find(item=>item.root===second.root);
  const originalWarning=f.vscode.window.showWarningMessage;
  f.vscode.window.showWarningMessage=async (...args) => {
    const answer=await originalWarning(...args);
    f.vscode.workspace.workspaceFolders[1].name='changed';
    f.vscode.workspace.workspaceFolders.reverse();
    return answer;
  };
  await assert.rejects(f.service.unlinkProject('gradle',selected),/workspace changed during review/);
  assert.equal(f.calls.folderUpdates.length,0);
  assert.equal(f.projects.length,3);
  f.service.dispose();
});

test('Gradle Unlink reports an unconfirmed model when refresh fails after folder removal',async t => {
  const f=fixture(t), second=secondGradleRoot(f);
  f.vscode.workspace.workspaceFolders.push({uri:f.vscode.Uri.file(second.root),name:'second'});
  f.projects.push({id:'gradle-independent',uri:pathToFileURL(second.root).href,root:second.root,
    name:path.basename(second.root),tool:'gradle',buildFingerprint:M.buildFingerprint(second.root),libraries:[]});
  f.service.refreshView();
  f.workbench.awaitWorkspaceReset=async()=>false;
  const result=await f.service.unlinkProject('gradle',
    f.service.getModel('gradle').roots.find(item=>item.root===second.root));
  assert.equal(result.status,'detached-unconfirmed');
  assert.equal(f.vscode.workspace.workspaceFolders.length,1);
  assert.equal(f.calls.reload.length,0);
  assert.match(f.calls.warnings.at(-1),/model is unconfirmed/);
  assert.equal(f.stored.has('rocketbrain.java.gradle.recentlyUnlinked.v1'),false);
  f.service.dispose();
});

test('Gradle Link refuses a selected build file through a junction ancestor',async t => {
  const f=fixture(t), second=secondGradleRoot(f), alias=path.join(f.parent,'linked-gradle-alias');
  try { fs.symlinkSync(second.root,alias,process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (problem) {
    if (['EPERM','EACCES'].includes(problem.code)) { f.service.dispose(); t.skip('Link creation is unavailable.'); return; }
    throw problem;
  }
  await assert.rejects(f.service.linkProject('gradle',{fsPath:path.join(alias,'build.gradle')}),
    /symbolic link or junction/);
  assert.equal(f.calls.folderUpdates.length,0);
  assert.equal(f.calls.reload.length,0);
  f.service.dispose();
});

test('cancelled and invalid Gradle links do not attach a folder or execute a build',async t => {
  const f=fixture(t), second=secondGradleRoot(f), original=M.buildFingerprint(second.root);
  assert.equal(await f.service.linkProject('gradle'),null);
  f.answers.push(undefined);
  assert.equal(await f.service.linkProject('gradle',{fsPath:second.file}),null);
  assert.equal(f.calls.folderUpdates.length,0);
  assert.equal(f.calls.reload.length,0);
  assert.equal(M.buildFingerprint(second.root),original);
  await assert.rejects(f.service.linkProject('gradle',{fsPath:path.join(second.root,'settings.gradle')}),
    /Choose build.gradle or build.gradle.kts/);
  fs.writeFileSync(path.join(second.root,'build.gradle.kts'),'plugins { java }');
  await assert.rejects(f.service.linkProject('gradle',{fsPath:second.file}),/one active/);
  assert.equal(f.calls.folderUpdates.length,0);
  assert.equal(f.calls.reload.length,0);
  f.service.dispose();
});

test('Gradle link rejects a changed descriptor after final approval before adding the folder',async t => {
  const f=fixture(t), second=secondGradleRoot(f);
  const warning=f.vscode.window.showWarningMessage;
  f.vscode.window.showWarningMessage=async (...args) => {
    const answer=await warning(...args);
    if (answer==='Link Project') fs.appendFileSync(second.file,'\n// changed while reviewing');
    return answer;
  };
  await assert.rejects(f.service.linkProject('gradle',{fsPath:second.file}),/project files or source directories changed/);
  assert.equal(f.calls.folderUpdates.length,0);
  assert.equal(f.calls.reload.length,0);
  f.service.dispose();
});

test('Gradle link does not silently change workspace-wide import settings',async t => {
  const f=fixture(t), second=secondGradleRoot(f);
  f.vscode.commands.executeCommand=async id => {
    assert.equal(id,'rocketbrain.desktop.buildImportSettingsDialog');
    return {status:'continue',distribution:'wrapper',javaHome:'',userHome:f.parent};
  };
  await assert.rejects(f.service.linkProject('gradle',{fsPath:second.file}),/current workspace-wide import settings/);
  assert.equal(f.calls.folderUpdates.length,0);
  assert.equal(f.calls.reload.length,0);
  f.service.dispose();
});

test('a second Gradle build already inside the workspace imports without a duplicate workspace folder',async t => {
  const f=fixture(t), root=path.join(f.workspace,'independent-inside');
  fs.mkdirSync(root);
  const file=path.join(root,'build.gradle');
  fs.writeFileSync(file,"plugins { id 'java' }\n");
  f.workbench.resyncProject=async options => {
    f.calls.reload.push(options);
    f.projects.push({id:'gradle-inside',uri:pathToFileURL(root).href,root,
      name:'independent-inside',tool:'gradle',buildFingerprint:M.buildFingerprint(root),libraries:[]});
    return f.workbench.getSnapshot();
  };
  const result=await f.service.linkProject('gradle',{fsPath:file});
  assert.equal(result.status,'linked');
  assert.equal(f.calls.folderUpdates.length,0);
  assert.equal(f.service.getModel('gradle').roots.length,2);
  f.service.dispose();
});

test('a rejected workspace-folder update never requests Gradle import',async t => {
  const f=fixture(t), second=secondGradleRoot(f);
  f.vscode.workspace.updateWorkspaceFolders=()=>false;
  await assert.rejects(f.service.linkProject('gradle',{fsPath:second.file}),/could not be added/);
  assert.equal(f.calls.reload.length,0);
  assert.equal(f.vscode.workspace.workspaceFolders.length,1);
  f.service.dispose();
});

test('a failed Gradle engine import leaves an attached folder clearly unconfirmed for inspection',async t => {
  const f=fixture(t), second=secondGradleRoot(f);
  f.workbench.resyncProject=async options => {f.calls.reload.push(options);throw Error('Java engine stopped');};
  const result=await f.service.linkProject('gradle',{fsPath:second.file});
  assert.equal(result.status,'attached-unconfirmed');
  assert.equal(f.vscode.workspace.workspaceFolders.length,2);
  assert.match(f.calls.warnings.at(-1),/model is unconfirmed/);
  assert.equal(f.service.getModel('gradle').roots.length,1);
  f.service.dispose();
});

test('Gradle Link Project reaches Java workbench import and verifies two JDT-observed Gradle roots',async t => {
  const primary=workbenchFixture.fixture(t,{tool:'gradle'}), host=workbenchFixture.fakeVscode(primary);
  const second=path.join(primary.parent,'second-independent-build');
  fs.mkdirSync(path.join(second,'src','main','java'),{recursive:true});
  fs.writeFileSync(path.join(second,'settings.gradle'),"rootProject.name = 'second-independent-build'\n");
  const secondFile=path.join(second,'build.gradle');
  fs.writeFileSync(secondFile,"plugins { id 'java' }\n");
  const secondUri=pathToFileURL(second).href, observed=[primary.uri];
  const firstDigest=M.hash(fs.readFileSync(path.join(primary.root,'build.gradle')));
  const secondDigest=M.hash(fs.readFileSync(secondFile));
  const originalRequest=host.java.requestWorkspaceCommand;
  host.java.requestWorkspaceCommand=async (name,args,...rest) => {
    if (name==='java.project.getAll') {host.requests.push({name,args});return [...observed];}
    if (name==='java.project.changeImportedProjects') {
      host.requests.push({name,args});
      assert.equal(args[0][0],pathToFileURL(secondFile).href);
      observed.push(secondUri);
      return null;
    }
    if (name==='java.project.getSettings') {
      const root=args[0]===secondUri?second:primary.root;
      host.requests.push({name,args});
      return {'org.eclipse.jdt.ls.core.sourcePaths':[path.join(root,'src','main','java')],
        'org.eclipse.jdt.ls.core.vm.location':primary.javaHome,
        'org.eclipse.jdt.ls.core.outputPath':path.join(root,'build','classes','java','main'),
        'org.eclipse.jdt.ls.core.natureIds':['org.eclipse.buildship.core.gradleprojectnature'],
        'org.eclipse.jdt.core.compiler.compliance':'25'};
    }
    if (name==='java.project.getClasspaths') {
      host.requests.push({name,args});
      return {projectRoot:args[0],classpaths:[],modulepaths:[]};
    }
    return originalRequest(name,args,...rest);
  };
  host.vscode.Uri.file=file=>({scheme:'file',fsPath:file,toString:()=>pathToFileURL(file).href});
  host.vscode.workspace.updateWorkspaceFolders=(index,count,...entries)=>{
    host.vscode.workspace.workspaceFolders.splice(index,count,...entries);
    host.foldersChanged.fire({added:entries,removed:[]});return true;
  };
  host.vscode.window.showWarningMessage=async (_message,_options,action)=>action;
  const workbench=registerJavaWorkbench(host.context,host.vscode,host.java,host.output,{runner:host.runner});
  t.after(()=>workbench.dispose());
  await workbench.refresh();
  const windows=registerBuildToolWindows(host.vscode,workbench,host.output);
  t.after(()=>windows.dispose());
  assert.deepEqual(windows.getModel('gradle').roots.map(item=>item.root),[primary.root]);
  const linked=await windows.linkProject('gradle',{fsPath:secondFile});
  assert.equal(linked.status,'linked');
  assert.deepEqual(windows.getModel('gradle').roots.map(item=>item.root),[primary.root,second]);
  assert.equal(host.requests.filter(item=>item.name==='java.project.changeImportedProjects').length,1);
  assert.equal(M.hash(fs.readFileSync(path.join(primary.root,'build.gradle'))),firstDigest);
  assert.equal(M.hash(fs.readFileSync(secondFile)),secondDigest);
});
