'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {test} = require('node:test');
const {createSmartStep,FORCE_OVER_REQUEST,FORCE_CURSOR_REQUEST} = require('../src/java/debug-step');
const {FORCE_STEP_BUILD,FORCE_EXECUTION_BUILD,FORCE_EXECUTION_BUILDS,resolveDebugBundle} = require('../src/java/debug-runtime');
const {resolveLaunch,serverSettings} = require('../src/java/runtime');
const {DapClient} = require('./java-debug-dap');
const {StdioLsp,until} = require('./helpers/stdio-lsp');

const runtimeConfig = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;

test('forced execution routes only to the focused paused Java session with a saved executable cursor source', async () => {
  const state = {state:'stopped',threadId:7,debugBuild:FORCE_STEP_BUILD};
  const calls = [];
  const session = {type:'rocketbrain-java',id:'fixture',async customRequest(...args) { calls.push(args); }};
  const file = path.resolve('ForceExecutionFixture.java');
  const document = {languageId:'java',uri:{scheme:'file',fsPath:file,toString:()=>pathToFileURL(file).href},
    lineAt:()=>({isEmptyOrWhitespace:false})};
  const editor = {document,selections:[{}],selection:{isEmpty:true,active:{line:12}}};
  const vscode = {debug:{activeDebugSession:session},window:{activeTextEditor:editor},workspace:{getWorkspaceFolder:()=>({})}};
  const service = createSmartStep(vscode,{getState:()=>state,ensureTrusted() {}});
  await assert.rejects(service.forceOver(),/This debug session runs an older Java debugger/);
  state.debugBuild = FORCE_EXECUTION_BUILD;
  vscode.debug.activeStackItem = {session,threadId:16};
  await assert.rejects(service.forceOver(),/Select the paused Java thread/);
  delete vscode.debug.activeStackItem;
  document.isDirty = true;
  assert.throws(()=>service.forceRunToCursor(),/saved Java workspace file/);
  document.isDirty = false;
  state.resuming = 17;
  await assert.rejects(service.forceRunToCursor(),/Pause the Java session/);
  delete state.resuming;
  await service.forceOver();
  await service.forceRunToCursor();
  assert.deepEqual(calls,[[FORCE_OVER_REQUEST,{threadId:7}],
    [FORCE_CURSOR_REQUEST,{threadId:7,uri:pathToFileURL(file).href,line:13}]]);
});

const java = [
  'package fixture;',
  'public class ForceExecutionFixture {',
  '  private static int conditions;',
  '  public static void main(String[] args) throws Exception {',
  '    int total = counted(0); // PREVIOUS_COUNT',
  '    total += stepping(1); // STEP_ORIGIN',
  '    total += counted(2); // STEP_DESTINATION',
  '    total += stepping(3); // IGNORE_CONDITION',
  '    total += counted(4); // IGNORE_COUNT',
  '    total += 1; // CURSOR',
  '    total += counted(5); // KEEP_COUNT_BELOW_LIMIT',
  '    total += counted(6); // KEEP_COUNT_REACH_LIMIT',
  '    total += stepping(7); // KEEP_CONDITION',
  '    total += 1; // COLD_ORIGIN',
  '    System.out.println(new ColdCursorTarget().finish(total));',
  '  }',
  '  private static int counted(int value) {',
  '    return value + 2; // COUNT_BREAKPOINT',
  '  }',
  '  private static int stepping(int value) throws Exception {',
  '    if (value == 1) { Thread.sleep(650); }',
  '    return value + 3; // CONDITIONAL_BREAKPOINT',
  '  }',
  '  private static boolean recordCondition() {',
  '    conditions++;',
  '    return true;',
  '  }',
  '}',
  ''
];

const coldSource = [
  'package fixture;',
  'class ColdCursorTarget {',
  '  int finish(int total) {',
  '    return total + 10;',
  '  }',
  '}',
  ''
].join('\n');

function line(tag) {
  const row = java.indexOf(java.find(text=>text.endsWith('// '+tag)))+1;
  assert.ok(row > 0,tag);
  return row;
}

test('two real JDT/JDI Java sessions isolate forced steps and preserve conditioned, counted and target-line breakpoints', {
  skip:!runtimeConfig && 'Provision the independent Java debugger.',timeout:180000
}, async t => {
  const {javaHome,serverPath,debugBundlePath,offlineDebugProject} = JSON.parse(await fs.readFile(runtimeConfig,'utf8'));
  const build = resolveDebugBundle(debugBundlePath,serverPath)?.build;
  if (!FORCE_EXECUTION_BUILDS.includes(build)) {
    return t.skip('The independent Java debugger needs the managed force-execution build.');
  }
  const coldBuild = build !== FORCE_EXECUTION_BUILD;
  const temp = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(temp,'rb-java-force-execution-'));
  t.after(async () => {
    const owned = await fs.realpath(root);
    assert.equal(path.dirname(owned),temp);
    assert.match(path.basename(owned),/^rb-java-force-execution-/);
    await fs.rm(owned,{recursive:true,force:true,maxRetries:8,retryDelay:150});
  });
  const project = path.join(root,'project');
  const file = path.join(project,'src','main','java','fixture','ForceExecutionFixture.java');
  const source = {name:path.basename(file),path:file};
  const sourceUri = pathToFileURL(file).href;
  const coldFile = path.join(path.dirname(file),'ColdCursorTarget.java');
  const rootUri = pathToFileURL(project).href;
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,java.join('\n'),{flag:'wx'});
  await fs.writeFile(coldFile,coldSource,{flag:'wx'});
  if (offlineDebugProject === true) {
    // The force-execution fixture has no dependencies. An explicit source
    // root lets JDT build it without resolving Maven plugins on a clean host.
    await fs.writeFile(path.join(project, '.project'),
      '<projectDescription><name>advanced-debug</name><projects/>' +
      '<buildSpec><buildCommand><name>org.eclipse.jdt.core.javabuilder</name><arguments/></buildCommand></buildSpec>' +
      '<natures><nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>');
    await fs.writeFile(path.join(project, '.classpath'),
      '<classpath><classpathentry kind="src" path="src/main/java"/>' +
      '<classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>' +
      '<classpathentry kind="output" path="bin"/></classpath>');
  } else await fs.copyFile(path.join(__dirname,'fixtures','java','debugger','pom.xml'),path.join(project,'pom.xml'));
  const settings = serverSettings([{name:'JavaSE-25',path:javaHome,default:true}]);
  const launch = resolveLaunch({javaHome,serverPath,debugBundlePath,storagePath:path.join(root,'jdt')});
  const lsp = new StdioLsp(launch);
  const clients = [];
  const mainClass = 'fixture.ForceExecutionFixture';
  const command = (name,...args)=>lsp.request('workspace/executeCommand',{command:name,arguments:args});
  try {
    await lsp.request('initialize',{processId:process.pid,rootUri,workspaceFolders:[{uri:rootUri,name:'forced-execution'}],
      capabilities:{workspace:{configuration:true}},initializationOptions:{bundles:launch.bundles,workspaceFolders:[rootUri],settings}},75000);
    lsp.notify('initialized',{});
    lsp.notify('workspace/didChangeConfiguration',{settings});
    lsp.notify('textDocument/didOpen',{textDocument:{uri:sourceUri,text:java.join('\n'),languageId:'java',version:1}});
    const {projectName} = await until(async ()=>(await command('vscode.java.resolveMainClass',rootUri))
      ?.find(item=>item.mainClass===mainClass),65000);
    const built = await command('vscode.java.buildWorkspace',JSON.stringify({mainClass,projectName,isFullBuild:false}));
    assert.ok(built==='SUCCEED' || built===1);
    const [modulePaths,classPaths] = await command('vscode.java.resolveClasspath',mainClass,projectName);
    const javaExec = await command('vscode.java.resolveJavaExecutable',mainClass,projectName);
    async function start(name) {
      const client = new DapClient(await command('vscode.java.startDebugSession'));
      clients.push(client);
      await client.request('initialize',{adapterID:'rocketbrain-java',clientID:'force-execution',linesStartAt1:true,columnsStartAt1:true,pathFormat:'path'});
      const started=client.request('launch',{type:'rocketbrain-java',name,mainClass,projectName,modulePaths,classPaths,javaExec,
        cwd:project,console:'internalConsole',sourcePaths:[]});
      started.catch(()=>{});
      await client.event('initialized');
      const {breakpoints} = await client.request('setBreakpoints',{source,breakpoints:[
        {line:line('STEP_ORIGIN')},{line:line('COUNT_BREAKPOINT'),hitCondition:'3'},
        {line:line('CONDITIONAL_BREAKPOINT'),condition:'recordCondition()'},{line:line('CURSOR')},
        ...(coldBuild ? [{line:line('COLD_ORIGIN')}] : [])
      ]});
      assert.equal(breakpoints.length,coldBuild ? 5 : 4);
      assert.ok(breakpoints.every(item=>item.verified));
      await client.request('configurationDone');
      await started;
      return client;
    }
    const frame = async (client,stop)=>(await client.request('stackTrace',{threadId:stop.threadId,startFrame:0,levels:1})).stackFrames[0];
    const proceed = async (client,stop,method,args={})=>{
      const after=client.events.length;
      await client.request(method,{threadId:stop.threadId,...args});
      return client.event('stopped',after,18000);
    };
    const evaluate = async (client,stop,expression)=>{
      const top = await frame(client,stop);
      return (await client.request('evaluate',{frameId:top.id,expression,context:'watch'})).result;
    };

    const forced = await start('forced session');
    const other = await start('ordinary session');
    let stop = await forced.event('stopped',0,18000);
    const otherStop = await other.event('stopped',0,18000);
    assert.equal((await frame(forced,stop)).line,line('STEP_ORIGIN'));
    assert.equal((await frame(other,otherStop)).line,line('STEP_ORIGIN'));
    const [stepped,unmuted] = await Promise.all([
      proceed(forced,stop,FORCE_OVER_REQUEST),proceed(other,otherStop,'next')
    ]);
    stop = stepped;
    const steppedFrame = await frame(forced,stop);
    assert.equal(stop.reason,'step',`Force step over suspended in ${steppedFrame.name} at line ${steppedFrame.line}.`);
    assert.equal(steppedFrame.line,line('STEP_DESTINATION'));
    assert.equal(unmuted.reason,'breakpoint');
    assert.equal((await frame(other,unmuted)).line,line('CONDITIONAL_BREAKPOINT'));
    assert.equal(await evaluate(forced,stop,'conditions'),'0');
    assert.equal(await evaluate(other,unmuted,'conditions'),'1');

    const invalid = forced.events.length;
    await assert.rejects(forced.request(FORCE_CURSOR_REQUEST,{threadId:stop.threadId,uri:sourceUri,line:1}),/no executable location/);
    assert.equal(forced.events.slice(invalid).some(event=>event.event==='continued'),false);
    stop = await proceed(forced,stop,FORCE_CURSOR_REQUEST,{uri:sourceUri,line:line('CURSOR')});
    assert.equal(stop.reason,'goto');
    assert.equal((await frame(forced,stop)).line,line('CURSOR'));
    assert.equal(await evaluate(forced,stop,'conditions'),'0');

    stop = await proceed(forced,stop,'continue');
    assert.equal(stop.reason,'breakpoint');
    assert.equal((await frame(forced,stop)).line,line('COUNT_BREAKPOINT'));
    assert.equal(await evaluate(forced,stop,'value'),'6','The two skipped hits must not consume or reset the count.');
    stop = await proceed(forced,stop,'continue');
    assert.equal((await frame(forced,stop)).line,line('CONDITIONAL_BREAKPOINT'));
    assert.equal(await evaluate(forced,stop,'conditions'),'1');
    if (coldBuild) {
      stop = await proceed(forced,stop,'continue');
      assert.equal((await frame(forced,stop)).line,line('COLD_ORIGIN'));
      const start = forced.events.length;
      const reply = await forced.request(FORCE_CURSOR_REQUEST,{threadId:stop.threadId,uri:pathToFileURL(coldFile).href,line:4});
      assert.equal(reply.pendingClassPreparation,true,'The JVM must load the fixture target after the request.');
      stop = await forced.event('stopped',start,18000);
      const current = await frame(forced,stop);
      assert.equal(stop.reason,'goto');
      assert.equal(current.line,4);
      assert.match(current.source.path,/ColdCursorTarget\.java$/u);
    }
    const end = forced.events.length;
    await forced.request('continue',{threadId:stop.threadId});
    await forced.event('terminated',end,18000);
  } finally {
    await Promise.all(clients.map(client=>client.close()));
    await lsp.close();
  }
});
