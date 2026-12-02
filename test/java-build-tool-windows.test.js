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
  const calls = {refresh:[],reload:[],discover:[],run:[],inspect:[],show:[],open:[],warnings:[],errors:[]};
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
  const handlers = new Map(), views = new Map(), answers = [];
  class EventEmitter {listeners=[];event=fn=>{this.listeners.push(fn);return {dispose(){}};};
    fire(value){for(const listener of this.listeners)listener(value);}dispose(){this.listeners=[];}}
  const vscode = {EventEmitter,TreeItem:class {constructor(label,state){this.label=label;this.collapsibleState=state;}},
    TreeItemCollapsibleState:{None:0,Collapsed:1},Uri:{file(file){return {scheme:'file',fsPath:file};}},
    ProgressLocation:{Notification:15},
    workspace:{isTrusted:true,workspaceFolders:[{uri:{scheme:'file',fsPath:workspace,
      toString:()=>pathToFileURL(workspace).href},name:'workspace'}],
      async openTextDocument(uri){calls.open.push(uri);return {uri};}},
    window:{createTreeView(id,{treeDataProvider}){const view={selection:[],provider:treeDataProvider,
      async reveal(node){this.revealed=node;},dispose(){}};views.set(id,view);return view;},
      async showQuickPick(items){return items[0];},
      async showWarningMessage(message,_options,choice){calls.warnings.push(message);return answers.length?answers.shift():choice;},
      async showErrorMessage(message){calls.errors.push(message);},
      async showTextDocument(document){return document;},
      async withProgress(_options,run){return run({}, {isCancellationRequested:false});}},
    commands:{registerCommand(id,handler){handlers.set(id,handler);return {dispose(){handlers.delete(id);}};}}};
  const service=registerBuildToolWindows(vscode,workbench,{appendLine(){}});
  return {parent,workspace,maven,gradle,projects,tasks,calls,workbench,handlers,views,answers,vscode,service};
}

test('Maven and Gradle have separate project trees with observed lifecycle, profiles, tasks and dependencies',t => {
  const f = fixture(t);
  const maven = f.service.getModel('maven'), gradle = f.service.getModel('gradle');
  assert.equal(maven.roots.length,1); assert.equal(gradle.roots.length,1);
  assert.deepEqual(maven.roots[0].children.map(item=>item.label),['Lifecycle','Plugins','Profiles','Dependencies']);
  assert.equal(maven.roots[0].children.find(item=>item.label==='Lifecycle').children.some(item=>item.taskName==='compile'),true);
  const plugins=maven.roots[0].children.find(item=>item.label==='Plugins').children;
  assert.equal(plugins[0].label,'org.apache.maven.plugins:maven-compiler-plugin:3.13.0');
  assert.equal(plugins[0].children[0].taskName.endsWith(':compile'),true);
  assert.deepEqual(maven.roots[0].children.find(item=>item.label==='Profiles').children.map(item=>item.label),['local']);
  assert.equal(maven.roots[0].children.find(item=>item.label==='Dependencies').children[0].label,'maven-library.jar');
  assert.deepEqual(gradle.roots[0].children.map(item=>item.label),['Run Configurations','Tasks','Dependencies']);
  assert.equal(gradle.roots[0].children.find(item=>item.label==='Tasks').children[0].kind,'loadTasks');
  assert.ok(f.handlers.has(command('maven','reloadAll')));
  assert.ok(f.handlers.has(command('gradle','runTask')));
  f.service.dispose();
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

test('cancelled reload and discovery perform no project execution; changed files invalidate old tree actions',async t => {
  const f = fixture(t);
  f.answers.push(undefined,undefined);
  assert.equal(await f.service.reloadOne('maven',f.service.getModel('maven').roots[0]),null);
  assert.equal(await f.service.discover('gradle',f.service.getModel('gradle').roots[0]),null);
  assert.equal(f.calls.reload.length,0);assert.equal(f.calls.discover.length,0);
  const old=f.service.getModel('maven').roots[0];
  const oldTask=old.children.find(item=>item.label==='Lifecycle').children.find(item=>item.taskName==='test');
  fs.appendFileSync(path.join(f.maven,'pom.xml'),'\n<!-- changed -->');
  await assert.rejects(f.service.reloadOne('maven',old),/Build files changed/);
  await assert.rejects(f.service.runTask('maven',oldTask),/Build files changed/);
  assert.equal(f.calls.reload.length,0);
  assert.equal(f.calls.run.length,0);
  f.service.refreshView();
  assert.equal(f.service.getModel('maven').roots[0].children[0].kind,'stale');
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
