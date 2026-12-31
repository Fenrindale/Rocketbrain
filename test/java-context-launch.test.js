'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const packageManifest = require('../package.json');
const {pathToFileURL} = require('node:url');
const {test} = require('node:test');
const {RUN_CONTEXT,DEBUG_CONTEXT,COVERAGE_CONTEXT,RUN_TEST_CONTEXT,MODIFY_CONTEXT,GUTTER_LAUNCH,GUTTER_TARGETS,
  mainCodeLensOffsets,registerJavaContextLaunch} = require('../src/java/context-launch-vscode');
const {createTemporaryRunConfigurations} = require('../src/java/temporary-run-configurations');
const {resolveLaunch,serverSettings} = require('../src/java/runtime');
const {DapClient} = require('./java-debug-dap');
const {StdioLsp,until} = require('./helpers/stdio-lsp');
const {provisionTestingRuntime,discoverTests,runTests} = require('../src/java/testing');
const {execute} = require('../src/java/testing/provision');

const runtimeConfig = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const kinds = {Class:4,Method:5,Enum:9,Interface:10,Struct:22};
const point = (line,character=0)=>({line,character});
const range = (start,end)=>({start:point(start),end:point(end,100)});
const method = (name,start,end)=>({name,kind:kinds.Method,range:range(start,end)});
const type = (name,start,end,children)=>({name,kind:kinds.Class,range:range(start,end),children});
const fixtureUri = file=>({scheme:'file',fsPath:file,toString:()=>pathToFileURL(file).href});

test('Java editor context menu reaches the current run and debug target when Code OSS passes its document URI',async t=>{
  const menu=packageManifest.contributes.menus['editor/context'];
  for(const command of [RUN_CONTEXT,DEBUG_CONTEXT]){
    const item=menu.find(entry=>entry.command===command);
    assert.ok(item,`${command} is missing from the Java editor context menu`);
    assert.match(item.when,/editorLangId == java/);
    assert.match(item.when,/rocketbrain\.workspaceMode == intellij/);
  }
  const f=fixture();t.after(()=>f.handler.dispose());
  f.state.main=[{mainClass:'fixture.Main',projectName:'compiled-project',range:range(2,2)}];
  f.state.symbols=[type('Main',0,6,[method('main(String[])',2,2)])];
  f.editor.selection.active=point(2);
  await f.commands.get(RUN_CONTEXT)(f.document.uri);
  await f.commands.get(DEBUG_CONTEXT)(f.document.uri);
  assert.deepEqual(f.launches.map(entry=>({mainClass:entry[1].mainClass,noDebug:entry[1].noDebug})),[
    {mainClass:'fixture.Main',noDebug:true},{mainClass:'fixture.Main',noDebug:false}]);
  assert.deepEqual(f.errors,[]);
});

function fixture(root = path.resolve('context-launch-fixture'),file = path.resolve(root,'src/main/java/fixture/Main.java'),temporaryConfigurations = null,more = {}) {
  const commands = new Map(), launches = [], savedRuns = [], testRuns = [], errors = [], prompts = [], fallbacks = [];
  const document = {languageId:'java',uri:fixtureUri(file),version:1,getText:()=>'',
    positionAt:offset=>{const before=document.getText().slice(0,offset).split('\n');return point(before.length-1,before.at(-1).length);}};
  const editor = {document,selections:[{}],selection:{active:point(3)}};
  const folder = {uri:fixtureUri(root)};
  const state = {saved:[],main:[],symbols:[],tests:{state:'ready',tests:[]},gutterSent:[]};
  const vscode = {
    SymbolKind:kinds,ProgressLocation:{Notification:1},
    Range:class {constructor(start,end){this.start=start;this.end=end;}},
    CodeLens:class {constructor(range,command){this.range=range;this.command=command;}},
    languages:{registerCodeLensProvider(_selector,provider){state.provider=provider;return {dispose(){state.provider=null;}};}},
    CancellationTokenSource:class {token={isCancellationRequested:false};cancel(){this.token.isCancellationRequested=true;}dispose(){}},
    workspace:{isTrusted:true,getWorkspaceFolder:()=>folder},
    window:{activeTextEditor:editor,withProgress:async (_options,work)=>work(null,{isCancellationRequested:false}),
      showQuickPick:async (items,options)=>{prompts.push({items,options});return items[0];},showErrorMessage:message=>errors.push(message),
      showInformationMessage:message=>prompts.push({message})},
    commands:{registerCommand(id,fn){commands.set(id,fn);return {dispose(){commands.delete(id);}};},
      async executeCommand(id,payload){if (id==='vscode.executeDocumentSymbolProvider') return state.symbols;
        if(id===GUTTER_TARGETS){state.gutterSent.push(payload);return true;}fallbacks.push(id);}},
    debug:{async startDebugging(...args){launches.push(args);return true;}}
  };
  const java = {
    async start() {},
    async requestWorkspaceCommand(id,args) {
      assert.equal(id,'vscode.java.resolveMainMethod');
      assert.deepEqual(args,[document.uri.toString()]);
      return state.main;
    },
    workbench:{onDidChange(listener){state.imported=listener;return{dispose(){state.imported=undefined;}};},
      hasActiveRunsOrTasks:()=>false,listRunConfigurations:()=>state.saved,start:async options=>savedRuns.push(options),
      getSnapshot:()=>({projects:[{uri:folder.uri.toString()}]})}
  };
  const testing = {...(more.testResults && {testResults:more.testResults}),snapshot:()=>state.tests,discover:async()=>state.discovered,run:async options=>testRuns.push(options)};
  const handler = registerJavaContextLaunch(vscode,{java,testing,temporaryConfigurations,...more});
  return {vscode,java,testing,document,editor,folder,state,commands,launches,savedRuns,testRuns,errors,prompts,fallbacks,handler};
}

test('JDT-confirmed Java main gains a real gutter target and its click runs that exact class',async t=>{
  const f=fixture();t.after(()=>f.handler.dispose());
  f.document.getText=()=>['class First {','  public static void main(String[] args) {}','}',
    'class Second {','  public static void main(String[] args) {}','}'].join('\n');
  f.state.main=[{mainClass:'fixture.Second',projectName:'compiled-project',range:range(4,4)}];
  await f.handler.refreshGutter();
  assert.deepEqual(f.state.gutterSent.at(-1).targets,[{line:3,label:'Second.main()'},{line:4,label:'Second.main()'}],'the class has the arrow, too');
  assert.ok(Number.isSafeInteger(f.state.gutterSent.at(-1).revision));
  f.editor.selection.active=point(0);
  await f.commands.get(GUTTER_LAUNCH)({uri:f.document.uri.toString(),line:4,debug:false});
  assert.equal(f.launches[0][1].mainClass,'fixture.Second');
  assert.equal(f.launches[0][1].noDebug,true);
  f.document.version++; f.state.main=[];
  await f.commands.get(GUTTER_LAUNCH)({uri:f.document.uri.toString(),line:4,debug:true});
  assert.equal(f.launches.length,1);
  assert.match(f.prompts.at(-1).message,/source changed/);
});

test('the arrow stays while a file is edited, moves once the engine has read the change, and starts an unsaved file',async t=>{
  const f=fixture();t.after(()=>f.handler.dispose());
  const lines=['class Main {','  public static void main(String[] args) {}','}'];
  f.document.getText=()=>lines.join('\n');f.vscode.workspace.saveAll=async()=>{f.document.isDirty=false;return true;};
  f.state.main=[{mainClass:'fixture.Main',projectName:'compiled-project',range:range(1,1)}];
  await f.handler.refreshGutter();
  assert.deepEqual(f.state.gutterSent.map(sent=>sent.targets.length),[0,2]);
  lines.splice(1,0,'  int added;');f.document.version++;f.document.isDirty=true;
  f.state.main=[{mainClass:'fixture.Main',projectName:'compiled-project',range:range(2,2)}];
  await f.handler.refreshGutter();
  assert.deepEqual(f.state.gutterSent.map(sent=>sent.targets.map(target=>target.line)),[[],[0,1],[0,2]],'no empty set between the two');
  // Edited once more, and pressed before the gutter was asked again.
  f.document.version++;
  await f.commands.get(GUTTER_LAUNCH)({uri:f.document.uri.toString(),line:2,debug:false});
  assert.equal(f.launches.length,1);
  lines.splice(2,1);f.document.version++;f.state.main=[];
  await f.handler.refreshGutter();
  assert.deepEqual(f.state.gutterSent.at(-1).targets,[],'a main method that is gone takes its arrow along');
});

test('tests have arrows before they were looked for, show how they ended, and run from them and from any line',async t=>{
  const root=path.resolve('context-launch-fixture'),file=path.resolve(root,'src/test/java/fixture/CalcTest.java');
  const ended=new Map(),listeners=[],f=fixture(root,file,null,{testResults:{outcomes:matches=>matches(pathToFileURL(file).href)?[...ended].map(([methodName,status])=>({className:'fixture.CalcTest',methodName,status})):[],subscribe:listener=>{listeners.push(listener);return {dispose(){}};}}});t.after(()=>f.handler.dispose());
  f.document.getText=()=>['package fixture;','import org.junit.Test;','class CalcTest {','  @Test','  public void adds() {}','  @Test','  public void doubles() {}','  int helper() { return 1; }','}'].join('\n');
  const item=(id,extra)=>({id,nativeId:'native-'+id,projectId:'one',uri:pathToFileURL(file).href,className:'fixture.CalcTest',...extra});
  f.state.tests={state:'ready',tests:[item('class',{kind:'container'}),item('adds',{kind:'test',methodName:'adds',line:4}),item('doubles',{kind:'test',methodName:'doubles',line:6})]};
  f.state.symbols=[type('CalcTest',2,8,[method('adds()',3,4),method('doubles()',5,6),method('helper()',7,7)])];
  await f.handler.refreshGutter();
  assert.deepEqual(f.state.gutterSent.at(-1).targets,[{line:2,label:'CalcTest',suite:true},{line:4,label:'adds()'},{line:6,label:'doubles()'}]);
  ended.set('adds','passed');await f.handler.refreshGutter();assert.deepEqual(f.state.gutterSent.at(-1).targets.map(target=>target.state),['passed','passed',undefined]);
  ended.set('doubles','failed');await f.handler.refreshGutter();assert.deepEqual(f.state.gutterSent.at(-1).targets.map(target=>target.state),['failed','passed','failed']);
  const press=async(line,debug)=>{await f.commands.get(GUTTER_LAUNCH)({uri:f.document.uri.toString(),line,debug});return f.testRuns.at(-1);};
  assert.deepEqual([(await press(6,false)).includeIds,(await press(2,true)).includeIds,f.testRuns.at(-1).debug],[['native-doubles'],['native-class'],true]);
  // The rows of the editor's menu: a test, anything else in the class, and a line above it.
  assert.deepEqual(f.handler.tests(f.document),[{name:'CalcTest',from:2,to:8},{name:'adds()',from:3,to:4},{name:'doubles()',from:5,to:6}]);
  for(const [line,id] of [[3,'native-adds'],[7,'native-class'],[0,'native-class']]){f.editor.selection.active=point(line);await f.commands.get(RUN_CONTEXT)();assert.deepEqual(f.testRuns.at(-1).includeIds,[id],String(line));}
  assert.deepEqual(f.errors,[]);assert.equal(listeners.length,1);
});

test('no Java main target is armed when the pinned desktop core registration is unavailable',async t=>{
  const f=fixture();t.after(()=>f.handler.dispose());
  f.document.getText=()=>['class Main {','  public static void main(String[] args) {}','}'].join('\n');
  f.state.main=[{mainClass:'fixture.Main',projectName:'compiled-project',range:range(1,1)}];
  const execute=f.vscode.commands.executeCommand;
  f.vscode.commands.executeCommand=(id,...args)=>id===GUTTER_TARGETS
    ? Promise.reject(Error('Desktop core is older')) : execute(id,...args);
  await f.handler.refreshGutter();
  assert.equal(f.state.gutterSent.length,0);
  await f.commands.get(GUTTER_LAUNCH)({uri:f.document.uri.toString(),line:1,debug:false});
  assert.equal(f.launches.length,0);
});

test('late gutter registration cannot clear a newer main target, and disposal sends a newer empty revision',async()=>{
  const f=fixture();
  f.document.getText=()=>['class Main {','  public static void main(String[] args) {}','}'].join('\n');
  f.state.main=[{mainClass:'fixture.Main',projectName:'compiled-project',range:range(1,1)}];
  const execute=f.vscode.commands.executeCommand;
  let releaseOld,delayed=true;
  f.vscode.commands.executeCommand=(id,payload)=>{
    if(id===GUTTER_TARGETS && payload.targets.length && delayed){
      delayed=false;
      f.state.gutterSent.push(payload);
      return new Promise(resolve=>{releaseOld=resolve;});
    }
    return execute(id,payload);
  };
  const first=f.handler.refreshGutter();
  await until(()=>releaseOld,3000);
  await f.handler.refreshGutter();
  releaseOld(true);
  await first;
  await f.commands.get(GUTTER_LAUNCH)({uri:f.document.uri.toString(),line:1,debug:false});
  assert.equal(f.launches.length,1);
  const latest=f.state.gutterSent.at(-1).revision;
  f.handler.dispose();
  assert.deepEqual(f.state.gutterSent.at(-1).targets,[]);
  assert.ok(f.state.gutterSent.at(-1).revision>latest);
});

test('a confirmed context main becomes one bounded temporary configuration after successful launch', async t=>{
  const temporaryConfigurations=createTemporaryRunConfigurations();
  const f=fixture(path.resolve('context-launch-fixture'),undefined,temporaryConfigurations);
  t.after(()=>f.handler.dispose());
  f.state.main=[{mainClass:'fixture.Main',projectName:'compiled-project',range:range(2,2)}];
  f.state.symbols=[type('Main',1,7,[method('main(String[])',2,6)])];
  await f.commands.get(RUN_CONTEXT)();
  await f.commands.get(DEBUG_CONTEXT)();
  assert.equal(temporaryConfigurations.list().length,1);
  assert.equal(temporaryConfigurations.list()[0].mainClass,'fixture.Main');
  assert.equal(temporaryConfigurations.list()[0].projectUri,f.folder.uri.toString());
  for(let n=0;n<6;n++) temporaryConfigurations.record({projectUri:f.folder.uri.toString(),
    name:'Another'+n,mainClass:'fixture.Another'+n,projectName:'compiled-project'});
  assert.equal(temporaryConfigurations.list().length,5);
  assert.equal(temporaryConfigurations.list().some(row=>row.mainClass==='fixture.Main'),false);
});

test('Run with Coverage measures the package of the class in front, and of the test at the caret',async t=>{
  const measured=[],coverage={usual:name=>[{name}],begin:request=>{measured.push(request);return{argument:'-javaagent:jacoco',settings:{rocketbrainCoverage:{id:'one'}}};}};
  const f=fixture(path.resolve('context-launch-fixture'),undefined,null,{coverage:()=>coverage});
  t.after(()=>f.handler.dispose());
  f.state.main=[{mainClass:'fixture.Main',projectName:'compiled-project',range:range(2,2)}];
  f.state.symbols=[type('Main',1,7,[method('main(String[])',2,6)])];
  await f.commands.get(COVERAGE_CONTEXT)();
  const [,configuration,options]=f.launches[0];
  assert.deepEqual([measured,configuration.vmArgs,configuration.rocketbrainCoverage,configuration.rocketbrainRunWindow,options.noDebug],
    [[{name:'Main',include:[{name:'fixture.Main'}]}],['-javaagent:jacoco'],{id:'one'},{type:'application',coverage:true},true]);
  // Without the window for it the command is not there.
  const plain=fixture();t.after(()=>plain.handler.dispose());
  assert.equal(plain.commands.has(COVERAGE_CONTEXT),false);
});

test('main CodeLens targets its own source line and still requires a JDT-confirmed launch', async t=>{
  const f=fixture(); t.after(()=>f.handler.dispose());
  const source=['class First {','  public static void main(String[] args) {}','}',
    'class Second {','  public static void main(String[] args) {}','}'].join('\n');
  f.document.getText=()=>source;
  f.state.main=[{mainClass:'fixture.First',projectName:'compiled-project',range:range(1,1)},
    {mainClass:'fixture.Second',projectName:'compiled-project',range:range(4,4)}];
  f.state.symbols=[type('First',0,2,[method('main(String[])',1,1)]),
    type('Second',3,5,[method('main(String[])',4,4)])];
  f.editor.selection.active=point(1);
  const lenses=f.state.provider.provideCodeLenses(f.document);
  assert.equal(lenses.length,4);
  assert.equal(lenses[2].range.start.line,4);
  await f.commands.get(lenses[2].command.command)(lenses[2].command.arguments[0]);
  assert.equal(f.launches[0][1].mainClass,'fixture.Second');
  f.state.tests={state:'ready',tests:[{uri:f.document.uri.toString(),className:'fixture.Second',
    projectId:'compiled-project',framework:'junit',nativeId:'whole-class',kind:'container'}]};
  await f.commands.get(lenses[2].command.command)(lenses[2].command.arguments[0]);
  assert.equal(f.launches[1][1].mainClass,'fixture.Second');
  assert.equal(f.testRuns.length,0);
  assert.deepEqual(mainCodeLensOffsets('// static void main(\nclass X {}'),[]);
  f.state.main=[];
  await f.commands.get(lenses[0].command.command)(lenses[0].command.arguments[0]);
  assert.match(f.errors[0],/did not confirm a main method/);
  assert.deepEqual(f.fallbacks,[]);
});

test('discovered Java test class and method editor actions run and debug their exact native selectors',async t=>{
  const root=path.resolve('context-launch-fixture');
  const f=fixture(root,path.join(root,'src','test','java','fixture','Cases.java'));
  t.after(()=>f.handler.dispose());
  f.document.getText=()=>['package fixture;','import org.junit.jupiter.api.Test;',
    'class Cases {','  @Test void chosen() {}','}'].join('\n');
  const uri=f.document.uri.toString();
  f.state.tests={state:'ready',tests:[
    {id:'class',nativeId:'native-class',projectId:'junit-project',kind:'container',
      uri,className:'fixture.Cases',line:2},
    {id:'method',nativeId:'native-method',projectId:'junit-project',parentId:'class',kind:'container',
      uri,className:'fixture.Cases',methodName:'chosen',line:3}]};
  const lenses=f.state.provider.provideCodeLenses(f.document);
  assert.deepEqual(lenses.map(lens=>lens.range.start.line),[2,2,3,3]);
  assert.match(lenses[2].command.title,/Run 'chosen'/);
  await f.commands.get(lenses[2].command.command)(lenses[2].command.arguments[0]);
  await f.commands.get(lenses[3].command.command)(lenses[3].command.arguments[0]);
  assert.deepEqual(f.testRuns,[{includeIds:['native-method'],debug:false},
    {includeIds:['native-method'],debug:true}]);
  f.state.tests.tests[1]={...f.state.tests.tests[1],nativeId:'changed-native'};
  await f.commands.get(lenses[2].command.command)(lenses[2].command.arguments[0]);
  assert.equal(f.testRuns.length,2);
  assert.match(f.errors.at(-1),/selected test changed/);
});

test('Ctrl+Shift+F10 test command runs the matching method and never falls through to a main class',async t=>{
  const root=path.resolve('context-launch-fixture');
  const f=fixture(root,path.join(root,'src','test','java','fixture','Cases.java'));
  t.after(()=>f.handler.dispose());
  f.document.getText=()=>['package fixture;','import org.junit.jupiter.api.Test;',
    'class Cases {','  @Test void chosen() {}','}'].join('\n');
  f.state.symbols=[type('Cases',2,4,[method('chosen()',3,3)])];
  f.editor.selection.active=point(3,15);
  f.state.tests={state:'ready',tests:[
    {id:'class',nativeId:'native-class',projectId:'junit-project',kind:'container',
      uri:f.document.uri.toString(),className:'fixture.Cases',line:2},
    {id:'method',nativeId:'native-method',projectId:'junit-project',parentId:'class',kind:'container',
      uri:f.document.uri.toString(),className:'fixture.Cases',methodName:'chosen',line:3}]};
  await f.commands.get(RUN_TEST_CONTEXT)();
  assert.deepEqual(f.testRuns,[{includeIds:['native-method'],debug:false}]);
  // A line outside the class stands for the class, as in IntelliJ IDEA.
  f.editor.selection.active=point(0);
  await f.commands.get(RUN_TEST_CONTEXT)();
  assert.deepEqual(f.testRuns.slice(1),[{includeIds:['native-class'],debug:false}]);
  f.state.tests={state:'ready',tests:[]};
  await f.commands.get(RUN_TEST_CONTEXT)();
  assert.equal(f.testRuns.length,2);
  assert.deepEqual(f.fallbacks,[]);
  assert.deepEqual(f.launches,[]);
  assert.match(f.errors.at(-1),/No discovered Java test matches/);
});

test('main CodeLens rejects a clicked source line outside every JDT main range when symbols are unavailable', async t=>{
  const f=fixture(); t.after(()=>f.handler.dispose());
  f.document.getText=()=>['class First {','  public static void main(String[] args) {}','}'].join('\n');
  f.state.symbols=[];
  f.state.main=[{mainClass:'fixture.Other',projectName:'compiled-project',range:range(9,9)}];
  const clicked=f.state.provider.provideCodeLenses(f.document)[0];
  assert.equal(clicked.range.start.line,1);
  await f.commands.get(clicked.command.command)(clicked.command.arguments[0]);
  assert.equal(f.launches.length,0);
  assert.equal(f.savedRuns.length,0);
  assert.equal(f.fallbacks.length,0);
  assert.match(f.errors[0],/did not confirm a main method/);
});

test('active Java launch chooses the enclosing JDT-confirmed main and its matching saved configuration', async t=>{
  const f = fixture();
  t.after(()=>f.handler.dispose());
  f.state.main = [
    {mainClass:'fixture.Main',projectName:'compiled-project',range:range(2,2)},
    {mainClass:'fixture.Alternate',projectName:'compiled-project',range:range(12,12)}
  ];
  f.state.symbols = [type('Main',1,7,[method('main(String[])',2,6)]),type('Alternate',10,16,[method('main(String[])',12,15)])];
  f.state.saved = [
    {id:'unrelated',mainClass:'fixture.Alternate',projectName:'compiled-project',projectUri:f.folder.uri.toString()},
    {id:'wrong-project',mainClass:'fixture.Main',projectName:'same-name-different-project',projectUri:f.folder.uri.toString()},
    {id:'current',mainClass:'fixture.Main',projectName:'compiled-project',projectUri:f.folder.uri.toString()}
  ];
  await f.commands.get(RUN_CONTEXT)();
  assert.deepEqual(f.savedRuns,[{configurationId:'current',debug:false}]);
  f.editor.selection.active = point(13);
  f.state.saved = [f.state.saved[2]];
  await f.commands.get(DEBUG_CONTEXT)();
  assert.equal(f.launches[0][1].mainClass,'fixture.Alternate');
  assert.equal(f.launches[0][1].noDebug,false);
  assert.deepEqual(f.launches[0][2],{noDebug:false});
  assert.deepEqual(f.prompts,[]);
  assert.deepEqual(f.fallbacks,[]);
  assert.deepEqual(f.errors,[]);
});

test('programs started from a source run beside each other, and the same one ends its earlier run',async t=>{
  const f=fixture(),sessions=[],stopped=[],asked=[],listeners={};let answer=true;
  f.handler.dispose();
  f.vscode.debug={activeDebugSession:{type:'rocketbrain-java'},
    onDidStartDebugSession(listener){listeners.start=listener;return{dispose(){listeners.start=undefined;}};},
    onDidTerminateDebugSession(listener){listeners.end=listener;return{dispose(){listeners.end=undefined;}};},
    async startDebugging(_folder,configuration){const session={type:'rocketbrain-java',configuration};sessions.push(session);listeners.start(session);return true;},
    async stopDebugging(session){stopped.push(session.configuration.mainClass);listeners.end(session);}};
  const execute=f.vscode.commands.executeCommand;
  f.vscode.commands.executeCommand=(id,...args)=>{if(id!=='rocketbrain.desktop.debug.parallel')return execute(id,...args);asked.push(args[0]);return Promise.resolve(answer);};
  f.java.workbench.hasActiveRunsOrTasks=()=>true;
  const handler=registerJavaContextLaunch(f.vscode,{java:f.java,testing:f.testing});t.after(()=>handler.dispose());
  f.state.main=[{mainClass:'fixture.Main',projectName:'p',range:range(2,2)},{mainClass:'fixture.Other',projectName:'p',range:range(12,12)}];
  f.state.symbols=[type('Main',1,7,[method('main(String[])',2,6)]),type('Other',10,16,[method('main(String[])',12,15)])];
  f.editor.selection.active=point(3);await f.commands.get(RUN_CONTEXT)();
  f.editor.selection.active=point(13);await f.commands.get(DEBUG_CONTEXT)();
  assert.deepEqual(sessions.map(item=>[item.configuration.mainClass,item.configuration.noDebug]),[['fixture.Main',true],['fixture.Other',false]]);
  assert.deepEqual([stopped,asked,f.errors],[[],[],[]]);
  // The same program in the same window starts again without a question.
  f.editor.selection.active=point(3);await f.commands.get(RUN_CONTEXT)();
  assert.deepEqual([sessions.length,stopped,asked],[3,['fixture.Main'],[]]);
  // In the other window it ends only after a yes.
  answer=false;await f.commands.get(DEBUG_CONTEXT)();assert.deepEqual([sessions.length,stopped.length,asked],[3,1,['Main']]);
  answer=true;await f.commands.get(DEBUG_CONTEXT)();assert.deepEqual([sessions.length,stopped,asked.length,f.errors],[4,['fixture.Main','fixture.Main'],2,[]]);
});

test('changed files are saved before a program starts from a source',async t=>{
  const f=fixture();t.after(()=>f.handler.dispose());let saves=0;
  f.state.main=[{mainClass:'fixture.Main',projectName:'p',range:range(2,2)}];
  f.state.symbols=[type('Main',1,7,[method('main(String[])',2,6)])];
  f.document.isDirty=true;f.vscode.workspace.saveAll=async untitled=>{assert.equal(untitled,false);saves++;f.document.isDirty=false;f.document.version++;return true;};
  await f.commands.get(RUN_CONTEXT)();
  assert.deepEqual([saves,f.launches.length,f.errors],[1,1,[]]);
  f.document.isDirty=true;f.vscode.workspace.saveAll=async()=>false;
  await f.commands.get(RUN_CONTEXT)();
  assert.equal(f.launches.length,1);assert.match(f.errors.at(-1),/Save the current Java source/u);
});

test('a Java test method uses its exact compiled selector and the class is used outside a runnable method', async t=>{
  const root = path.resolve('context-launch-fixture');
  const f = fixture(root,path.join(root,'src','test','java','fixture','Cases.java'));
  t.after(()=>f.handler.dispose());
  const base = {uri:f.document.uri.toString(),className:'fixture.Cases',projectId:'compiled',framework:'junit'};
  f.state.symbols = [type('Cases',1,26,[method('choice(String)',3,8),method('choice(int)',10,15),method('helper()',20,24)])];
  f.state.tests = {state:'stale',tests:[]};
  f.state.discovered = {state:'ready',tests:[
    {...base,id:'class',nativeId:'class-selector',kind:'container'},
    {...base,id:'string',nativeId:'string-selector',kind:'container',methodName:'choice',line:4},
    {...base,id:'invocation',nativeId:'previous-invocation',parentId:'string',kind:'test',methodName:'choice',line:4},
    {...base,id:'int',nativeId:'int-selector',kind:'test',methodName:'choice',line:11}
  ]};
  f.editor.selection.active = point(5);
  await f.commands.get(RUN_CONTEXT)();
  f.state.tests = f.state.discovered;
  f.editor.selection.active = point(11);
  await f.commands.get(DEBUG_CONTEXT)();
  f.editor.selection.active = point(23);
  await f.commands.get(RUN_CONTEXT)();
  assert.deepEqual(f.testRuns,[{includeIds:['string-selector'],debug:false},{includeIds:['int-selector'],debug:true},
    {includeIds:['class-selector'],debug:false}]);
  assert.equal(f.prompts.length,0);
  assert.deepEqual(f.fallbacks,[]);
  assert.deepEqual(f.errors,[]);
});

test('no runnable current class starts nothing and moving the caret cancels an in-flight launch', async t=>{
  const f = fixture();
  t.after(()=>f.handler.dispose());
  f.state.main = [{mainClass:'fixture.UnrelatedClassInFile',projectName:'proj',range:range(12,12)}];
  f.state.symbols = [type('Active',1,7,[]),type('UnrelatedClassInFile',10,16,[method('main(String[])',12,15)])];
  await f.commands.get(RUN_CONTEXT)();
  assert.deepEqual(f.fallbacks,[]);
  const pending = Promise.withResolvers();
  f.java.requestWorkspaceCommand = ()=>pending.promise;
  const waiting = f.commands.get(DEBUG_CONTEXT)();
  f.editor.selection.active = point(13);
  pending.resolve(f.state.main);
  await waiting;
  assert.equal(f.launches.length,0);
  assert.equal(f.fallbacks.length,0);
  assert.deepEqual(f.errors,[]);
});

test('real Eclipse JDT confirms two gutter targets and launches the selected Java process in run and debug', {
  skip:!runtimeConfig,timeout:180000
}, async t=>{
  const {javaHome,serverPath,debugBundlePath} = JSON.parse(await fs.readFile(runtimeConfig,'utf8'));
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent,'rb-java-context-launch-'));
  t.after(async()=>{
    const owned = await fs.realpath(root);
    assert.equal(path.dirname(owned),parent);
    assert.match(path.basename(owned),/^rb-java-context-launch-/);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:150});
  });
  const project = path.join(root,'project'),file = path.join(project,'src','main','java','fixture','First.java');
  await fs.mkdir(path.dirname(file),{recursive:true});
  const text = [
    'package fixture;',
    'public class First {',
    '  public static void main(String[] args) {',
    '    System.out.println("UNRELATED_CONTEXT_FIRST");',
    '  }',
    '}',
    'class Second {',
    '  public static void main(String[] args) {',
    '    System.out.println("EXACT_CONTEXT_SECOND");',
    '  }',
    '}',
    ''
  ].join('\n');
  await fs.writeFile(file,text,{flag:'wx'});
  await fs.copyFile(path.join(__dirname,'fixtures','java','debugger','pom.xml'),path.join(project,'pom.xml'));
  const projectUri = pathToFileURL(project).href, uri = pathToFileURL(file).href;
  const launch = resolveLaunch({javaHome,serverPath,debugBundlePath,storagePath:path.join(root,'jdt')});
  const settings = serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  const lsp = new StdioLsp(launch), clients = [];
  const cmd = (command,args=[])=>lsp.request('workspace/executeCommand',{command,arguments:args});
  const f = fixture(project,file,null,true);
  try {
    await lsp.request('initialize',{processId:process.pid,rootUri:projectUri,workspaceFolders:[{uri:projectUri,name:'context-launch'}],
      capabilities:{workspace:{configuration:true},textDocument:{documentSymbol:{hierarchicalDocumentSymbolSupport:true}}},
      initializationOptions:{bundles:launch.bundles,workspaceFolders:[projectUri],settings}},75000);
    lsp.notify('initialized',{});
    lsp.notify('workspace/didChangeConfiguration',{settings});
    lsp.notify('textDocument/didOpen',{textDocument:{uri,text,languageId:'java',version:1}});
    const mains = await until(async()=>{
      const result = await cmd('vscode.java.resolveMainMethod',[uri]);
      return result?.length===2 ? result : undefined;
    },65000);
    assert.deepEqual(mains.map(item=>item.mainClass).sort(),['fixture.First','fixture.Second']);
    f.java.requestWorkspaceCommand = (id,args)=>cmd(id,args);
    const actual = await lsp.request('textDocument/documentSymbol',{textDocument:{uri}});
    const forEditor = items=>items.map(item=>({...item,kind:item.kind-1,children:forEditor(item.children||[])}));
    f.state.symbols = forEditor(actual);
    f.document.getText = ()=>text;
    f.editor.selection.active = point(8,12);
    f.state.saved = [{id:'other',mainClass:'fixture.First',projectName:mains[0].projectName,projectUri}];
    await f.handler.refreshGutter();
    // The line of a class with a main method has an arrow too.
    assert.deepEqual(f.state.gutterSent.at(-1).targets.map(item=>item.line),[1,2,6,7]);
    f.vscode.debug.startDebugging = async (_folder,config,options)=>{
      assert.equal(config.mainClass,'fixture.Second');
      assert.equal(config.noDebug,options.noDebug);
      const built = await cmd('vscode.java.buildWorkspace',[JSON.stringify({mainClass:config.mainClass,projectName:config.projectName,isFullBuild:false})]);
      assert.ok(built==='SUCCEED' || built===1);
      const [modulePaths,classPaths] = await cmd('vscode.java.resolveClasspath',[config.mainClass,config.projectName]);
      const javaExec = await cmd('vscode.java.resolveJavaExecutable',[config.mainClass,config.projectName]);
      const client = new DapClient(await cmd('vscode.java.startDebugSession'));
      clients.push(client);
      await client.request('initialize',{adapterID:'rocketbrain-java',clientID:'context-launch',linesStartAt1:true,columnsStartAt1:true,pathFormat:'path'});
      const started = client.request('launch',{...config,modulePaths,classPaths,javaExec,cwd:project,console:'internalConsole',sourcePaths:[]});
      started.catch(()=>{});
      if (!config.noDebug) {
        await client.event('initialized');
        const {breakpoints} = await client.request('setBreakpoints',{source:{path:file,name:path.basename(file)},breakpoints:[{line:9}]});
        assert.ok(breakpoints[0]?.verified);
        await client.request('configurationDone');
      }
      await started;
      if (!config.noDebug) {
        const stopped = await client.event('stopped',0,18000);
        const frame = (await client.request('stackTrace',{threadId:stopped.threadId,startFrame:0,levels:1})).stackFrames[0];
        assert.match(frame.name,/Second\.main/u);
        assert.equal(frame.line,9);
        await client.request('continue',{threadId:stopped.threadId});
      }
      await client.event('terminated',0,18000);
      const output = client.events.filter(event=>event.event==='output').map(event=>event.body.output).join('');
      assert.match(output,/EXACT_CONTEXT_SECOND/u);
      assert.doesNotMatch(output,/UNRELATED_CONTEXT_FIRST/u);
      return true;
    };
    await f.commands.get(GUTTER_LAUNCH)({uri,line:7,debug:false});
    await f.commands.get(GUTTER_LAUNCH)({uri,line:7,debug:true});
    assert.deepEqual(f.errors,[]);
    assert.deepEqual(f.fallbacks,[]);
    assert.deepEqual(f.prompts,[]);
    assert.equal(clients.length,2);
  } finally {
    f.handler.dispose();
    await Promise.all(clients.map(client=>client.close()));
    await lsp.close();
  }
});

test('context run uses the exact selector from real JUnit bytecode discovery', {skip:!runtimeConfig,timeout:150000}, async t=>{
  const {javaHome} = JSON.parse(await fs.readFile(runtimeConfig,'utf8'));
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent,'rb-java-context-junit-'));
  t.after(async()=>{
    const owned = await fs.realpath(root);
    assert.equal(path.dirname(owned),parent);
    assert.match(path.basename(owned),/^rb-java-context-junit-/);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:150});
  });
  const workspace = path.join(root,'workspace'), sources = path.join(workspace,'src','test','java');
  const file = path.join(sources,'fixture','ContextTests.java'), classes = path.join(workspace,'classes');
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.mkdir(classes);
  const text = [
    'package fixture;',
    'import org.junit.jupiter.api.Test;',
    'class ContextTests {',
    '  @Test void selected() {',
    '    System.out.println("EXACT_CONTEXT_TEST");',
    '  }',
    '  @Test void other() {',
    '    throw new AssertionError("UNRELATED_CONTEXT_TEST_RAN");',
    '  }',
    '}',
    ''
  ].join('\n');
  await fs.writeFile(file,text,{flag:'wx'});
  const runtime = await provisionTestingRuntime({target:path.join(root,'runtime'),javaHome,
    cacheDirectory:process.env.RB_JAVA_CONTEXT_TEST_DOWNLOADS || path.join(root,'downloads')});
  const javac = path.join(javaHome,'bin','javac'+(process.platform==='win32' ? '.exe' : ''));
  const compiled = await execute(javac,['-g','-encoding','UTF-8','-classpath',runtime.junitJar,'-d',classes,file],{cwd:workspace});
  assert.equal(compiled.code,0,compiled.output);
  const config = {workspace,javaHome,runtime,classPath:[classes],testClassPaths:[classes],sourceRoots:[sources],
    classDirectories:[classes],outputRoot:path.join(workspace,'results'),timeoutMs:15000};
  const f = fixture(workspace,file);
  t.after(()=>f.handler.dispose());
  f.document.getText = ()=>text;
  f.editor.selection.active = point(4,16);
  f.state.symbols = [type('ContextTests',2,9,[method('selected()',3,5),method('other()',6,8)])];
  f.state.tests = {state:'stale',tests:[]};
  f.testing.discover = async()=>{
    const found = await discoverTests(config);
    assert.equal(found.state,'completed');
    assert.ok(found.tests.some(item=>item.methodName==='other'));
    return {state:'ready',tests:found.tests.map(item=>({...item,nativeId:item.id,framework:'junit',projectId:'live'}))};
  };
  f.java.requestWorkspaceCommand = ()=>assert.fail('Test context must precede main-class lookup.');
  f.testing.run = async ({includeIds,debug})=>{
    assert.equal(debug,false);
    assert.equal(includeIds.length,1);
    const result = await runTests(config,{selectors:[{kind:'uniqueId',value:includeIds[0]}]});
    assert.equal(result.summary.testsStarted,1);
    assert.equal(result.summary.testsSucceeded,1);
    assert.equal(result.summary.testsFailed,0);
    assert.match(result.output,/EXACT_CONTEXT_TEST/u);
    assert.doesNotMatch(result.output,/UNRELATED_CONTEXT_TEST_RAN/u);
    return result;
  };
  const result = await f.commands.get(RUN_CONTEXT)();
  assert.equal(result?.state,'completed',f.errors.join('\n'));
  assert.deepEqual(f.prompts,[]);
  assert.deepEqual(f.fallbacks,[]);
});

test('Run and Debug of the editor menu stay on while another program runs', () => {
  const { commands, menus } = packageManifest.contributes;
  for (const command of ['rocketbrain.java.runContextConfiguration', 'rocketbrain.java.debugContextConfiguration']) {
    assert.doesNotMatch(commands.find(item => item.command === command).enablement ?? '', /inDebugMode/u);
    const rows = menus['editor/context'].filter(item => item.command === command);
    assert.ok(rows.length && rows.every(item => !/inDebugMode/u.test(item.when)), command);
  }
});

test('Modify Run Configuration… opens the configuration Run Current File would use, without saving, running or choosing it',async t=>{
  const temporaryConfigurations=createTemporaryRunConfigurations(), used=[], saves=[], dialogs=[];
  const f=fixture(path.resolve('context-launch-fixture'),undefined,temporaryConfigurations,{selection:{used:async id=>used.push(id)}});
  t.after(()=>f.handler.dispose());
  const before=f.vscode.commands.executeCommand;
  f.vscode.commands.executeCommand=async (id,payload)=>id==='rocketbrain.desktop.runConfigurationsDialog' ? dialogs.push(payload) : before(id,payload);
  f.vscode.workspace.saveAll=async()=>{saves.push(1);return true;};
  f.document.isDirty=true;
  f.state.main=[{mainClass:'fixture.Main',projectName:'compiled-project',range:range(2,2)}];
  f.state.symbols=[type('Main',1,7,[method('main(String[])',2,6)])];
  // A class without a configuration gets its temporary one, as Cover did in IntelliJ IDEA 2026.3 (docs/desktop-03500-run-current-sql-file.md).
  await f.commands.get(MODIFY_CONTEXT)();
  const [made]=temporaryConfigurations.list();
  assert.deepEqual([made.name,made.mainClass],['Main','fixture.Main']);
  assert.deepEqual(dialogs,[{selectedId:made.id,modify:true}]);
  assert.deepEqual([f.launches,f.savedRuns,used,saves,f.errors],[[],[],[],[],[]]);
  // A saved configuration of the class is the one opened, as "Kilo" of demo.App was.
  f.state.saved=[{id:'kilo',mainClass:'fixture.Main',projectName:'compiled-project',projectUri:f.folder.uri.toString()}];
  await f.commands.get(MODIFY_CONTEXT)();
  assert.deepEqual([dialogs.at(-1),temporaryConfigurations.list().length,used,f.savedRuns],[{selectedId:'kilo',modify:true},1,[],[]]);
});

test('Modify Run Configuration… opens nothing for tests, which run without a configuration',async t=>{
  const root=path.resolve('context-launch-fixture'), temporaryConfigurations=createTemporaryRunConfigurations(), dialogs=[];
  const f=fixture(root,path.join(root,'src','test','java','fixture','Cases.java'),temporaryConfigurations);
  t.after(()=>f.handler.dispose());
  const before=f.vscode.commands.executeCommand;
  f.vscode.commands.executeCommand=async (id,payload)=>id==='rocketbrain.desktop.runConfigurationsDialog' ? dialogs.push(payload) : before(id,payload);
  f.document.getText=()=>['package fixture;','import org.junit.jupiter.api.Test;','class Cases {','  @Test void chosen() {}','}'].join('\n');
  f.state.symbols=[type('Cases',2,4,[method('chosen()',3,3)])];
  f.editor.selection.active=point(3,15);
  f.state.tests={state:'ready',tests:[{id:'class',nativeId:'native-class',projectId:'junit-project',kind:'container',
    uri:f.document.uri.toString(),className:'fixture.Cases',line:2}]};
  await f.commands.get(MODIFY_CONTEXT)();
  assert.deepEqual([dialogs,f.testRuns,f.launches,temporaryConfigurations.list(),f.errors],[[],[],[],[],[]]);
});

test('Run waits while the Java engine imports the project, says so, and starts once it is done (docs/desktop-04190-run-waits-for-indexing.md)',async t=>{
  const f=fixture();t.after(()=>f.handler.dispose());
  const reports=[];let indexing=true,finish;
  f.vscode.window.withProgress=async (_options,work)=>work({report:value=>reports.push(value)},{isCancellationRequested:false});
  f.java.getState=()=>({ready:!indexing});
  f.java.whenIndexed=()=>new Promise(resolve=>{finish=resolve;});
  f.state.main=[{mainClass:'fixture.Main',projectName:'compiled-project',range:range(2,2)}];
  f.state.symbols=[type('Main',0,6,[method('main(String[])',2,2)])];
  f.editor.selection.active=point(2);
  const running=f.commands.get(RUN_CONTEXT)(f.document.uri);
  for(let tries=0;tries<50&&!finish;tries++)await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual([reports,f.launches.length],[[{message:'Waiting for indexing to finish…'}],0],'nothing is asked of the engine yet');
  indexing=false;finish(true);await running;
  assert.equal(f.launches[0][1].mainClass,'fixture.Main');
  assert.deepEqual(f.errors,[]);
  // Once indexed, Run does not wait or say anything.
  reports.length=0;await f.commands.get(RUN_CONTEXT)(f.document.uri);
  assert.deepEqual([reports,f.launches.length],[[],2]);
});

test('Run that the engine leaves unindexed says so and starts nothing, and a cancelled wait is quiet',async t=>{
  const f=fixture();t.after(()=>f.handler.dispose());
  f.java.getState=()=>({ready:false});
  f.java.whenIndexed=async()=>false;
  f.state.main=[{mainClass:'fixture.Main',projectName:'compiled-project',range:range(2,2)}];
  f.state.symbols=[type('Main',0,6,[method('main(String[])',2,2)])];
  f.editor.selection.active=point(2);
  await f.commands.get(RUN_CONTEXT)(f.document.uri);
  assert.equal(f.launches.length,0);
  assert.match(f.errors.join('\n'),/Java project indexing has not finished/);
  f.errors.length=0;
  f.vscode.window.withProgress=async (_options,work)=>work(null,{isCancellationRequested:true});
  await f.commands.get(RUN_CONTEXT)(f.document.uri);
  assert.deepEqual([f.launches.length,f.errors],[0,[]]);
  // The gutter asks for no arrows before the import ends.
  const before=f.state.gutterSent.length;
  await f.handler.refreshGutter();
  assert.equal(f.state.gutterSent.filter(sent=>sent.targets.length).length,0);
  assert.ok(f.state.gutterSent.length>=before);
});
